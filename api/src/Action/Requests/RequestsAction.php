<?php

declare(strict_types=1);

namespace App\Action\Requests;

use App\Domain\Demand\RequestEstimator;
use App\Domain\Demand\RequestMatching;
use App\Domain\Demand\RequestSearch;
use App\Domain\Demand\RideRequests;
use App\Domain\Matching\TripMatcher;
use App\Domain\Trips\Trips;
use App\Domain\Users\Users;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class RequestsAction
{
    public function __construct(
        private RideRequests $requests,
        private RequestEstimator $estimator,
        private RequestSearch $search,
        private RequestMatching $matching,
        private Trips $trips,
        private Users $users,
        private RateLimiter $limiter,
    ) {
    }

    public function list(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, ['items' => $this->requests->ofUser(RequireAuth::userId($request))]);
    }

    public function create(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $in = Input::body($request);
        $origin = $in->point('from');
        $dest = $in->point('to');
        $originLabel = $in->string('from_label', 1, 160);
        $destLabel = $in->string('to_label', 1, 160);
        $day = $in->date('date');
        $fromHour = $in->int('from_hour', 0, 23, 0);
        $toHour = $in->int('to_hour', 1, 24, 24);
        $seats = $in->int('seats', 1, 8, 1);
        $comment = $in->optionalString('comment', 500);
        $originRadius = $in->int('from_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
        $destRadius = $in->int('to_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
        if ($toHour <= $fromHour) {
            $in->fail('to_hour', 'request.window_order');
        }
        $windowEnd = $day->modify("+{$toHour} hours");
        if ($windowEnd < new \DateTimeImmutable()) {
            $in->fail('date', 'request.window_past');
        }
        $in->validate();

        // Ориентир цены строится через Valhalla — беречь её от перебора форм.
        $this->limiter->hit('request:' . $userId, 30, 600);

        $id = $this->requests->create(
            $userId, $origin, $originLabel, $originRadius, $dest, $destLabel, $destRadius,
            $day->modify("+{$fromHour} hours"), $windowEnd, $seats,
            $comment, $this->estimator->estimate($origin, $dest),
        );

        return Json::respond($response, ['id' => $id], 201);
    }

    /** @param array{id: string} $args */
    public function close(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        if (!Input::isUuid($args['id']) || !$this->requests->close($args['id'], RequireAuth::userId($request))) {
            throw ApiException::notFound('request');
        }

        return Json::noContent($response);
    }

    /** Сколько будет стоить такая поездка: ориентир до того, как нашёлся водитель. */
    public function estimate(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->limiter->hit('estimate:' . ($request->getServerParams()['REMOTE_ADDR'] ?? '-'), 60, 60);
        $in = Input::query($request);
        $origin = $in->point('from');
        $dest = $in->point('to');
        $in->validate();
        if ($origin->distanceTo($dest) < 1000) {
            $in->fail('to', 'search.too_close');
            $in->validate();
        }

        return Json::respond($response, ['estimate' => $this->estimator->estimate($origin, $dest)]);
    }

    /** Обратный поиск: кого водитель подобрал бы по дороге. */
    public function search(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $driverId = RequireAuth::userId($request);
        $this->limiter->hit('demand-search:' . $driverId, 60, 60);
        $in = Input::query($request);
        $origin = $in->point('from');
        $dest = $in->point('to');
        $day = $in->date('date');
        $seats = $in->int('seats', 1, 8, 3);
        $sort = $in->enum('sort', ['fit', 'time', 'price'], 'fit');
        $in->validate();
        if ($origin->distanceTo($dest) < 1000) {
            $in->fail('to', 'search.too_close');
            $in->validate();
        }

        return Json::respond($response, $this->search->along($driverId, $origin, $dest, $day, $seats, $sort));
    }

    /**
     * Водитель зовёт попутчика в свою поездку. Бронь всё равно создаёт
     * пассажир — приглашение только показывает ему посчитанный вариант.
     *
     * @param array{id: string} $args
     */
    public function invite(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $driverId = RequireAuth::userId($request);
        if (!Input::isUuid($args['id'])) {
            throw ApiException::notFound('request');
        }
        $in = Input::body($request);
        $tripId = $in->uuid('trip_id');
        $in->validate();

        $ride = $this->requests->find($args['id']) ?? throw ApiException::notFound('request');
        if ($ride['passenger_id'] === $driverId) {
            throw ApiException::conflict('own_trip');
        }
        if ($ride['status'] !== 'open') {
            throw ApiException::conflict('request_closed');
        }

        $trip = $this->trips->find($tripId) ?? throw ApiException::notFound('trip');
        if ($trip['driver_id'] !== $driverId) {
            throw ApiException::forbidden();
        }
        if ($trip['status'] !== 'published') {
            throw ApiException::conflict('trip_closed');
        }
        if ((int) $trip['seats_free'] < (int) $ride['seats']) {
            throw ApiException::conflict('no_seats');
        }
        if ($this->requests->hasMatch((string) $ride['id'], $tripId)) {
            throw ApiException::conflict('already_invited');
        }
        if (!$this->matching->invite($ride, $tripId, $this->users->name($driverId))) {
            throw ApiException::conflict('request_no_fit');
        }

        return Json::noContent($response);
    }

    /** Публичная карта спроса. */
    public function demand(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $in = Input::query($request);
        $from = $in->has('date') ? $in->date('date') : new \DateTimeImmutable('today', new \DateTimeZone('Europe/Moscow'));
        $days = $in->int('days', 1, 14, 7);
        $in->validate();
        $to = $from->modify("+{$days} days");

        return Json::respond($response, [
            'hexagons' => $this->requests->heatmap($from, $to),
            'flows' => $this->requests->flows($from, $to),
            // Спрос по дням показывается всегда на две недели вперёд: выбранный
            // период — это подсветка внутри полосы, а не её длина.
            'days' => $this->requests->daily($from, 14),
        ]);
    }

    /** Спрос вдоль собственных поездок водителя. */
    public function mine(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, ['items' => $this->requests->alongMyTrips(RequireAuth::userId($request))]);
    }
}
