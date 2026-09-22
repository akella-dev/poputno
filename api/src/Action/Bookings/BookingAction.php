<?php

declare(strict_types=1);

namespace App\Action\Bookings;

use App\Domain\Bookings\BookingService;
use App\Domain\Bookings\Bookings;
use App\Domain\Matching\TripMatcher;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class BookingAction
{
    public function __construct(private BookingService $service, private Bookings $bookings, private RateLimiter $limiter)
    {
    }

    /** @param array{id: string} $args id поездки */
    public function create(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $this->limiter->hit('book:' . $userId, 30, 3600);
        if (!Input::isUuid($args['id'])) {
            throw ApiException::notFound('trip');
        }

        $in = Input::body($request);
        $a = $in->point('from');
        $b = $in->point('to');
        $aLabel = $in->string('from_label', 1, 160);
        $bLabel = $in->string('to_label', 1, 160);
        $seats = $in->int('seats', 1, 8, 1);
        $pickup = $in->string('pickup', 4, 40);
        $dropoff = $in->string('dropoff', 4, 40);
        $message = $in->optionalString('message', 500);
        $aRadius = $in->int('from_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
        $bRadius = $in->int('to_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
        $journeyId = $in->has('journey_id') ? $in->uuid('journey_id') : null;
        $leg = $in->has('leg') ? $in->int('leg', 1, 3) : null;
        $in->validate();

        $id = $this->service->book(
            $args['id'], $userId, $a, $b, $aLabel, $bLabel, $seats,
            ['pickup' => $pickup, 'dropoff' => $dropoff], $message, $journeyId, $leg, $aRadius, $bRadius,
        );

        return Json::respond($response, ['booking' => Bookings::present($this->bookings->find($id) ?? [], true)], 201);
    }

    /** @param array{id: string} $args */
    public function confirm(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->service->confirm(self::id($args), RequireAuth::userId($request));

        return $this->fresh($response, $args['id']);
    }

    /** @param array{id: string} $args */
    public function reject(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->service->reject(self::id($args), RequireAuth::userId($request));

        return $this->fresh($response, $args['id']);
    }

    /** @param array{id: string} $args */
    public function cancel(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->service->cancel(self::id($args), RequireAuth::userId($request));

        return $this->fresh($response, $args['id']);
    }

    /** Мои поездки пассажиром. */
    public function mine(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $upcoming = (Input::query($request)->optionalString('scope') ?? 'upcoming') !== 'past';

        return Json::respond($response, ['items' => $this->bookings->ofPassenger(RequireAuth::userId($request), $upcoming)]);
    }

    private function fresh(ResponseInterface $response, string $id): ResponseInterface
    {
        return Json::respond($response, ['booking' => Bookings::present($this->bookings->find($id) ?? [], true)]);
    }

    /** @param array{id: string} $args */
    private static function id(array $args): string
    {
        return Input::isUuid($args['id']) ? $args['id'] : throw ApiException::notFound('booking');
    }
}
