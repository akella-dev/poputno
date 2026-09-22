<?php

declare(strict_types=1);

namespace App\Domain\Trips;

use App\Domain\Geo\Point;
use App\Domain\Routing\Valhalla;
use App\Infrastructure\Realtime;
use Doctrine\DBAL\Connection;

/**
 * Перестраивает маршрут поездки через все подтверждённые точки посадки и
 * высадки. После этого каждая следующая бронь считает крюк уже от реального
 * пути водителя, а время посадки у всех пассажиров обновляется.
 */
final readonly class RouteRebuilder
{
    public function __construct(
        private Connection $db,
        private Valhalla $valhalla,
        private Trips $trips,
        private Realtime $realtime,
    ) {
    }

    public function rebuild(string $tripId): void
    {
        $trip = $this->db->fetchAssociative(
            'SELECT ST_Y(origin::geometry) AS olat, ST_X(origin::geometry) AS olon,
                    ST_Y(dest::geometry) AS dlat, ST_X(dest::geometry) AS dlon, departure_at
               FROM trips WHERE id = ?',
            [$tripId],
        );
        if ($trip === false) {
            return;
        }
        $rows = $this->db->fetchAllAssociative(
            "SELECT id, pickup_offset_s, dropoff_offset_s,
                    ST_Y(pickup::geometry) AS plat, ST_X(pickup::geometry) AS plon,
                    ST_Y(dropoff::geometry) AS dlat, ST_X(dropoff::geometry) AS dlon
               FROM bookings WHERE trip_id = ? AND status = 'confirmed'",
            [$tripId],
        );

        // Порядок остановок — по времени проезда, посадка раньше высадки той же брони.
        $waypoints = [];
        foreach ($rows as $row) {
            $waypoints[] = ['booking' => $row['id'], 'type' => 'pickup', 'at' => (int) $row['pickup_offset_s'], 'order' => 0, 'point' => new Point((float) $row['plat'], (float) $row['plon'])];
            $waypoints[] = ['booking' => $row['id'], 'type' => 'dropoff', 'at' => (int) $row['dropoff_offset_s'], 'order' => 1, 'point' => new Point((float) $row['dlat'], (float) $row['dlon'])];
        }
        usort($waypoints, static fn (array $a, array $b): int => [$a['at'], $a['order']] <=> [$b['at'], $b['order']]);

        if ($waypoints === []) {
            // Пассажиров не осталось — возвращаем маршрут, который водитель выбрал сам.
            $this->db->executeStatement(
                'UPDATE trips
                    SET route = base_route,
                        duration_s = ST_M(ST_EndPoint(base_route))::int,
                        distance_m = ST_Length(ST_Force2D(base_route)::geography)::int,
                        arrival_at = departure_at + make_interval(secs => ST_M(ST_EndPoint(base_route)))
                  WHERE id = ?',
                [$tripId],
            );
            $this->trips->rebuildHubs($tripId);
            $this->realtime->emit(['trip:' . $tripId], 'trip.updated', ['trip_id' => $tripId]);

            return;
        }

        $locations = [
            new Point((float) $trip['olat'], (float) $trip['olon']),
            ...array_column($waypoints, 'point'),
            new Point((float) $trip['dlat'], (float) $trip['dlon']),
        ];
        $route = $this->valhalla->route($locations)[0];

        $this->db->transactional(function (Connection $db) use ($tripId, $route, $waypoints): void {
            $db->executeStatement(
                'UPDATE trips
                    SET route = ST_Simplify(ST_GeomFromEWKT(:route), :tol),
                        distance_m = :distance, duration_s = :duration, toll_m = :toll,
                        arrival_at = departure_at + make_interval(secs => :duration)
                  WHERE id = :id',
                [
                    'route' => $route->wktM(),
                    'tol' => Trips::SIMPLIFY_DEG,
                    'distance' => (int) round($route->distanceM),
                    'duration' => (int) round($route->durationS),
                    'toll' => (int) round($route->tollM),
                    'id' => $tripId,
                ],
            );
            // Участок k заканчивается в остановке k: её время — сумма длительностей участков до неё.
            $offset = 0.0;
            foreach ($waypoints as $k => $wp) {
                $offset += $route->legs[$k]['duration'] ?? 0.0;
                $db->executeStatement(
                    "UPDATE bookings SET {$wp['type']}_offset_s = ?, updated_at = now() WHERE id = ?",
                    [(int) round($offset), $wp['booking']],
                );
            }
        });
        $this->trips->rebuildHubs($tripId);
        $this->realtime->emit(['trip:' . $tripId], 'trip.updated', ['trip_id' => $tripId]);
    }
}
