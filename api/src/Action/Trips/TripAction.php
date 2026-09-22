<?php

declare(strict_types=1);

namespace App\Action\Trips;

use App\Domain\Bookings\Bookings;
use App\Domain\Matching\TripMatcher;
use App\Domain\Trips\Trips;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\I18n\Translator;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class TripAction
{
    public function __construct(private Trips $trips, private TripMatcher $matcher, private Bookings $bookings, private Translator $translator)
    {
    }

    /**
     * Поездка целиком. С `from`/`to` в query — ещё и как именно этот водитель
     * заберёт пассажира (для перехода из выдачи поиска).
     *
     * @param array{id: string} $args
     */
    public function get(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $row = Input::isUuid($args['id']) ? $this->trips->find($args['id']) : null;
        if ($row === null) {
            throw ApiException::notFound('trip');
        }
        $viewer = RequireAuth::optionalUserId($request);
        $isDriver = $viewer === $row['driver_id'];

        $data = [
            'trip' => Trips::present($row),
            'hubs' => $this->trips->hubs($row['id']),
            'stops' => $this->trips->stops($row['id']),
            'is_driver' => $isDriver,
            'my_booking' => $viewer !== null && !$isDriver ? $this->bookings->activeFor($row['id'], $viewer) : null,
            'bookings' => $isDriver ? $this->bookings->ofTrip($row['id']) : null,
        ];

        $in = Input::query($request);
        if ($in->has('from') && $in->has('to') && !$isDriver) {
            $a = $in->point('from');
            $b = $in->point('to');
            $seats = $in->int('seats', 1, 8, 1);
            $aRadius = $in->int('from_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
            $bRadius = $in->int('to_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
            $in->validate();
            $departure = new \DateTimeImmutable((string) $row['departure_at']);
            $data['match'] = $this->matcher->search(
                $a,
                $b,
                $in->optionalString('from_label', 160) ?? $this->translator->t('place.origin'),
                $in->optionalString('to_label', 160) ?? $this->translator->t('place.dest'),
                $departure->modify('-1 day'),
                $departure->modify('+2 days'),
                $seats,
                $viewer,
                $row['id'],
                aRadius: $aRadius,
                bRadius: $bRadius,
            )[0] ?? null;
        }

        return Json::respond($response, $data);
    }

    /** Поездки водителя: предстоящие или прошедшие. */
    public function mine(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $upcoming = (Input::query($request)->optionalString('scope') ?? 'upcoming') !== 'past';

        return Json::respond($response, [
            'items' => array_map(Trips::present(...), $this->trips->ofDriver(RequireAuth::userId($request), $upcoming)),
        ]);
    }
}
