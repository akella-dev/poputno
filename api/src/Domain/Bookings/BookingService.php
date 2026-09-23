<?php

declare(strict_types=1);

namespace App\Domain\Bookings;

use App\Domain\Geo\Point;
use App\Domain\Matching\TripMatcher;
use App\Domain\Notifications\Notifier;
use App\Domain\Routing\RoutingUnavailable;
use App\Domain\Trips\RouteRebuilder;
use App\Http\ApiException;
use App\Infrastructure\EventBus;
use App\Infrastructure\Realtime;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;

/**
 * Жизненный цикл брони: запрос → подтверждение/отказ → поездка → завершение.
 * Места списываются только при подтверждении и под блокировкой строки поездки:
 * два водителя-клика или две брони не продадут одно место дважды.
 */
final readonly class BookingService
{
    public function __construct(
        private Connection $db,
        private TripMatcher $matcher,
        private RouteRebuilder $rebuilder,
        private Bookings $bookings,
        private Notifier $notifier,
        private Realtime $realtime,
        private EventBus $events,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * Бронь выбранного варианта посадки. Цена и время пересчитываются на сервере
     * тем же алгоритмом, что и в поиске: клиенту не доверяем ни цену, ни крюк.
     *
     * @param array{pickup: string, dropoff: string} $optionKeys
     */
    public function book(
        string $tripId,
        string $passengerId,
        Point $a,
        Point $b,
        string $aLabel,
        string $bLabel,
        int $seats,
        array $optionKeys,
        ?string $message,
        ?string $journeyId = null,
        ?int $leg = null,
        int $aRadius = TripMatcher::STOP_WALK_RADIUS_M,
        int $bRadius = TripMatcher::STOP_WALK_RADIUS_M,
    ): string {
        $trip = $this->db->fetchAssociative('SELECT driver_id, status, departure_at, instant_booking, origin_label, dest_label FROM trips WHERE id = ?', [$tripId])
            ?: throw ApiException::notFound('trip');
        if ($trip['driver_id'] === $passengerId) {
            throw ApiException::conflict('own_trip');
        }
        if ($trip['status'] !== 'published') {
            throw ApiException::conflict('trip_closed');
        }

        $departure = new DateTimeImmutable((string) $trip['departure_at']);
        $match = $this->matcher->search(
            $a, $b, $aLabel, $bLabel,
            $departure->modify('-1 day'), $departure->modify('+2 days'),
            $seats, $passengerId, $tripId, $optionKeys, $aRadius, $bRadius,
        )[0] ?? throw ApiException::conflict('no_longer_fits');

        $id = $this->db->transactional(function (Connection $db) use ($tripId, $passengerId, $seats, $match, $message, $journeyId, $leg): string {
            $free = (int) $db->fetchOne('SELECT seats_free FROM trips WHERE id = ? FOR UPDATE', [$tripId]);
            if ($free < $seats) {
                throw ApiException::conflict('no_seats');
            }
            if ($db->fetchOne("SELECT 1 FROM bookings WHERE trip_id = ? AND passenger_id = ? AND status IN ('pending', 'confirmed')", [$tripId, $passengerId])) {
                throw ApiException::conflict('already_booked');
            }

            return (string) $db->fetchOne(
                'INSERT INTO bookings (trip_id, passenger_id, seats,
                        pickup, pickup_label, pickup_kind, pickup_walk_s,
                        dropoff, dropoff_label, dropoff_kind, dropoff_walk_s,
                        pickup_offset_s, dropoff_offset_s, detour_s, distance_m, price, price_parts, message, journey_id, leg,
                        pickup_access, dropoff_access)
                 VALUES (?, ?, ?, ?::geography, ?, ?, ?, ?::geography, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 RETURNING id',
                [
                    $tripId, $passengerId, $seats,
                    Point::fromArray($match['pickup']['point'])->wkt(), self::fullLabel($match['pickup']), $match['pickup']['kind'], $match['pickup']['walk_s'],
                    Point::fromArray($match['dropoff']['point'])->wkt(), self::fullLabel($match['dropoff']), $match['dropoff']['kind'], $match['dropoff']['walk_s'],
                    $match['pickup']['offset_s'], $match['dropoff']['offset_s'], $match['detour_s'], $match['segment_m'],
                    $match['price']['price'], json_encode($match['price']), $message, $journeyId, $leg,
                    $match['pickup']['access'], $match['dropoff']['access'],
                ],
            );
        });

        $passenger = (string) $this->db->fetchOne('SELECT name FROM users WHERE id = ?', [$passengerId]);
        $route = $trip['origin_label'] . ' → ' . $trip['dest_label'];

        if ($trip['instant_booking']) {
            $this->confirm($id, (string) $trip['driver_id']);
            $this->notifier->notify(
                (string) $trip['driver_id'],
                'booking.instant',
                ['passenger' => $passenger, 'seats' => $seats, 'route' => $route, 'detour' => (int) round($match['detour_s'] / 60)],
                "/trips/{$tripId}",
                email: true,
            );
        } else {
            $this->notifier->notify(
                (string) $trip['driver_id'],
                'booking.requested',
                ['passenger' => $passenger, 'seats' => $seats, 'route' => $route, 'pickup' => $match['pickup']['label'], 'detour' => (int) round($match['detour_s'] / 60)],
                "/trips/{$tripId}",
                email: true,
            );
        }
        $this->realtime->emit(['trip:' . $tripId], 'booking.changed', ['trip_id' => $tripId]);

        return $id;
    }

    public function confirm(string $bookingId, string $driverId): void
    {
        $booking = $this->owned($bookingId, $driverId, asDriver: true);
        $this->db->transactional(function (Connection $db) use ($booking): void {
            $trip = $db->fetchAssociative('SELECT seats_free, status FROM trips WHERE id = ? FOR UPDATE', [$booking['trip_id']]);
            $status = $db->fetchOne('SELECT status FROM bookings WHERE id = ? FOR UPDATE', [$booking['id']]);
            if ($status !== 'pending') {
                throw ApiException::conflict('not_pending');
            }
            if ($trip === false || $trip['status'] !== 'published') {
                throw ApiException::conflict('trip_closed');
            }
            if ((int) $trip['seats_free'] < (int) $booking['seats']) {
                throw ApiException::conflict('no_seats');
            }
            $db->executeStatement("UPDATE bookings SET status = 'confirmed', updated_at = now() WHERE id = ?", [$booking['id']]);
            $db->executeStatement('UPDATE trips SET seats_free = seats_free - ? WHERE id = ?', [$booking['seats'], $booking['trip_id']]);
        });

        $this->rebuildRoute((string) $booking['trip_id']);
        $this->notifier->notify(
            (string) $booking['passenger_id'],
            'booking.confirmed',
            ['driver' => $booking['driver_name'], 'pickup' => $booking['pickup_label']],
            "/trips/{$booking['trip_id']}",
            email: true,
        );
        $this->closeMatchingRequests((string) $booking['passenger_id'], (string) $booking['trip_id']);
        // Пока бронь ждала ответа, пассажира не пускали в комнату поездки — о решении он узнаёт в своей.
        $this->realtime->emit(['trip:' . $booking['trip_id'], 'user:' . $booking['passenger_id']], 'booking.changed', ['trip_id' => $booking['trip_id']]);
    }

    public function reject(string $bookingId, string $driverId): void
    {
        $booking = $this->owned($bookingId, $driverId, asDriver: true);
        $updated = $this->db->executeStatement(
            "UPDATE bookings SET status = 'rejected', updated_at = now() WHERE id = ? AND status = 'pending'",
            [$bookingId],
        );
        if ($updated === 0) {
            throw ApiException::conflict('not_pending');
        }
        $this->notifier->notify(
            (string) $booking['passenger_id'],
            'booking.rejected',
            ['route' => "{$booking['origin_label']} → {$booking['dest_label']}"],
            '/search',
        );
        $this->realtime->emit(['trip:' . $booking['trip_id'], 'user:' . $booking['passenger_id']], 'booking.changed', ['trip_id' => $booking['trip_id']]);
    }

    /** Отмена пассажиром: подтверждённое место возвращается, маршрут водителя перестраивается. */
    public function cancel(string $bookingId, string $passengerId): void
    {
        $booking = $this->owned($bookingId, $passengerId, asDriver: false);
        $wasConfirmed = $this->db->transactional(function (Connection $db) use ($booking): bool {
            $db->fetchOne('SELECT 1 FROM trips WHERE id = ? FOR UPDATE', [$booking['trip_id']]);
            $status = $db->fetchOne('SELECT status FROM bookings WHERE id = ? FOR UPDATE', [$booking['id']]);
            if (!in_array($status, ['pending', 'confirmed'], true)) {
                throw ApiException::conflict('not_active');
            }
            $db->executeStatement("UPDATE bookings SET status = 'cancelled', updated_at = now() WHERE id = ?", [$booking['id']]);
            if ($status === 'confirmed') {
                $db->executeStatement('UPDATE trips SET seats_free = seats_free + ? WHERE id = ?', [$booking['seats'], $booking['trip_id']]);
            }

            return $status === 'confirmed';
        });

        if ($wasConfirmed) {
            $this->rebuildRoute((string) $booking['trip_id']);
        }
        $this->notifier->notify(
            (string) $booking['driver_id'],
            'booking.cancelled',
            ['passenger' => $booking['passenger_name'], 'route' => "{$booking['origin_label']} → {$booking['dest_label']}"],
            "/trips/{$booking['trip_id']}",
        );
        $this->realtime->emit(['trip:' . $booking['trip_id']], 'booking.changed', ['trip_id' => $booking['trip_id']]);
    }

    /** Водитель отменяет поездку целиком — все активные брони отменяются. */
    public function cancelTrip(string $tripId, string $driverId): void
    {
        $trip = $this->db->fetchAssociative('SELECT driver_id, status, origin_label, dest_label FROM trips WHERE id = ?', [$tripId]);
        if ($trip === false || $trip['driver_id'] !== $driverId) {
            throw ApiException::notFound('trip');
        }
        $this->cancelTripRow($tripId, $trip);
    }

    /**
     * Снятие поездки модератором. Водитель узнаёт причину — он не отменял и
     * иначе решил бы, что сервис сломался.
     */
    public function cancelByStaff(string $tripId, string $reason): int
    {
        $trip = $this->db->fetchAssociative('SELECT driver_id, status, origin_label, dest_label FROM trips WHERE id = ?', [$tripId]);
        if ($trip === false) {
            throw ApiException::notFound('trip');
        }
        $passengers = $this->cancelTripRow($tripId, $trip);
        $this->notifier->notify(
            (string) $trip['driver_id'],
            'trip.removed',
            ['route' => "{$trip['origin_label']} → {$trip['dest_label']}", 'reason' => $reason],
            '/me/trips',
            email: true,
        );

        return count($passengers);
    }

    /**
     * @param array<string, mixed> $trip
     * @return list<mixed> пассажиры, чьи брони отменились
     */
    private function cancelTripRow(string $tripId, array $trip): array
    {
        if (!in_array($trip['status'], ['published'], true)) {
            throw ApiException::conflict('trip_not_cancellable');
        }
        $passengers = $this->db->transactional(function (Connection $db) use ($tripId): array {
            $db->executeStatement("UPDATE trips SET status = 'cancelled', finished_at = now() WHERE id = ?", [$tripId]);

            return $db->fetchFirstColumn(
                "UPDATE bookings SET status = 'cancelled', updated_at = now()
                  WHERE trip_id = ? AND status IN ('pending', 'confirmed') RETURNING passenger_id",
                [$tripId],
            );
        });
        foreach ($passengers as $passengerId) {
            $this->notifier->notify(
                (string) $passengerId,
                'trip.cancelled',
                ['route' => "{$trip['origin_label']} → {$trip['dest_label']}"],
                '/search',
                email: true,
            );
        }
        $this->realtime->emit(['trip:' . $tripId], 'trip.updated', ['trip_id' => $tripId]);

        return $passengers;
    }

    /** Начало поездки: включается живой трекинг. */
    public function start(string $tripId, string $driverId): void
    {
        $trip = $this->driverTrip($tripId, $driverId);
        if ($trip['status'] !== 'published') {
            throw ApiException::conflict('trip_not_startable');
        }
        $this->db->executeStatement("UPDATE trips SET status = 'in_progress', started_at = now() WHERE id = ?", [$tripId]);
        // Неподтверждённые запросы к этому моменту уже неактуальны.
        $this->db->executeStatement("UPDATE bookings SET status = 'rejected', updated_at = now() WHERE trip_id = ? AND status = 'pending'", [$tripId]);
        foreach ($this->confirmedPassengers($tripId) as $passengerId) {
            $this->notifier->notify($passengerId, 'trip.started', link: "/live/{$tripId}");
        }
        $this->realtime->emit(['trip:' . $tripId], 'trip.updated', ['trip_id' => $tripId, 'status' => 'in_progress']);
        $this->events->publish('trip.started', ['trip_id' => $tripId]);
    }

    public function finish(string $tripId, string $driverId): void
    {
        $trip = $this->driverTrip($tripId, $driverId);
        if (!in_array($trip['status'], ['published', 'in_progress'], true)) {
            throw ApiException::conflict('trip_not_finishable');
        }
        $this->complete($tripId);
    }

    /** Завершение (водителем или планировщиком): брони закрываются, всем — просьба об отзыве. */
    public function complete(string $tripId): void
    {
        $passengers = $this->db->transactional(function (Connection $db) use ($tripId): array {
            $db->executeStatement("UPDATE trips SET status = 'completed', finished_at = now() WHERE id = ?", [$tripId]);
            $db->executeStatement("UPDATE bookings SET status = 'rejected', updated_at = now() WHERE trip_id = ? AND status = 'pending'", [$tripId]);

            return $db->fetchFirstColumn(
                "UPDATE bookings SET status = 'completed', updated_at = now() WHERE trip_id = ? AND status = 'confirmed' RETURNING passenger_id",
                [$tripId],
            );
        });
        $driverId = (string) $this->db->fetchOne('SELECT driver_id FROM trips WHERE id = ?', [$tripId]);
        foreach ($passengers as $passengerId) {
            $this->notifier->notify((string) $passengerId, 'review.passenger', link: "/trips/{$tripId}");
        }
        if ($passengers !== []) {
            $this->notifier->notify($driverId, 'review.driver', link: "/trips/{$tripId}");
        }
        $this->realtime->emit(['trip:' . $tripId], 'trip.updated', ['trip_id' => $tripId, 'status' => 'completed']);
    }

    /** @return list<string> */
    public function confirmedPassengers(string $tripId): array
    {
        return array_map('strval', $this->db->fetchFirstColumn(
            "SELECT passenger_id FROM bookings WHERE trip_id = ? AND status IN ('confirmed', 'completed')",
            [$tripId],
        ));
    }

    private function rebuildRoute(string $tripId): void
    {
        try {
            $this->rebuilder->rebuild($tripId);
        } catch (RoutingUnavailable $e) {
            // Бронь важнее геометрии: маршрут останется прежним, время посадки — из поиска.
            $this->logger->error('Маршрут не перестроен', ['trip_id' => $tripId, 'error' => $e->getMessage()]);
        }
    }

    /** Запросы пассажира, закрытые найденной поездкой, больше не рассылаются. */
    private function closeMatchingRequests(string $passengerId, string $tripId): void
    {
        $this->db->executeStatement(
            "UPDATE ride_requests r SET status = 'closed'
               FROM request_matches m
              WHERE m.request_id = r.id AND m.trip_id = ? AND r.passenger_id = ? AND r.status = 'open'",
            [$tripId, $passengerId],
        );
    }

    /** @return array<string, mixed> */
    private function owned(string $bookingId, string $userId, bool $asDriver): array
    {
        $booking = $this->bookings->find($bookingId);
        $owner = $booking === null ? null : ($asDriver ? $booking['driver_id'] : $booking['passenger_id']);
        if ($booking === null || $owner !== $userId) {
            throw ApiException::notFound('booking');
        }

        return $booking;
    }

    /** @return array<string, mixed> */
    private function driverTrip(string $tripId, string $driverId): array
    {
        $trip = $this->db->fetchAssociative('SELECT id, driver_id, status FROM trips WHERE id = ?', [$tripId]);
        if ($trip === false || $trip['driver_id'] !== $driverId) {
            throw ApiException::notFound('trip');
        }

        return $trip;
    }

    /** @param array<string, mixed> $option */
    private static function fullLabel(array $option): string
    {
        return $option['near'] !== null && $option['key'] !== 'door'
            ? $option['label'] . ', ' . $option['near']
            : (string) $option['label'];
    }
}
