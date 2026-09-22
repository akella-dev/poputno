<?php

declare(strict_types=1);

namespace App\Domain\Trips;

use App\Domain\Geocoding\Places;
use App\Domain\Routing\Route;
use App\Domain\Users\Avatars;
use App\I18n\Translator;
use Doctrine\DBAL\Connection;

/**
 * Хранилище поездок. Маршрут упрощается при записи (≈5 м): у Valhalla на
 * 700 км выходит 10+ тысяч вершин, а поиску и карте хватает в разы меньше.
 * ST_Simplify сохраняет M-координату оставшихся вершин.
 */
final readonly class Trips
{
    public const float SIMPLIFY_DEG = 0.00005;

    /**
     * Общая часть SELECT: координаты точек и маршрут в виде полилинии для фронта.
     * Подписи на языке запроса — отдельными колонками `*_label_l`: исходные
     * подписи нужны в логике (поиск, уведомления) как есть.
     */
    private const string COLUMNS = "
        t.*,
        ST_Y(t.origin::geometry) AS origin_lat, ST_X(t.origin::geometry) AS origin_lon,
        ST_Y(t.dest::geometry) AS dest_lat, ST_X(t.dest::geometry) AS dest_lon,
        ST_AsEncodedPolyline(ST_Force2D(t.route), 6) AS polyline,
        u.name AS driver_name, u.avatar_seed AS driver_seed, u.avatar_path AS driver_avatar, u.prefs AS driver_prefs,
        (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE target_id = t.driver_id) AS driver_rating,
        (SELECT count(*) FROM reviews WHERE target_id = t.driver_id) AS driver_reviews,
        c.brand AS car_brand, c.model AS car_model, c.color AS car_color, c.seats AS car_seats,
        c.fuel AS car_fuel, c.consumption AS car_consumption";

    public function __construct(private Connection $db, private Translator $translator)
    {
    }

    private function columns(): string
    {
        $locale = $this->translator->locale();

        return self::COLUMNS . ',
        ' . Places::labelSql('t.origin_label', 't.origin', $locale) . ' AS origin_label_l,
        ' . Places::labelSql('t.dest_label', 't.dest', $locale) . ' AS dest_label_l';
    }

    /** @param array<string, mixed> $data */
    public function insert(array $data, Route $route): string
    {
        return (string) $this->db->fetchOne(
            'INSERT INTO trips (driver_id, car_id, origin, origin_label, dest, dest_label, departure_at, arrival_at,
                                base_route, route, distance_m, duration_s, toll_m, seats_total, seats_free,
                                max_detour_s, price, price_cap, cost, instant_booking, comment)
             VALUES (:driver, :car, :origin::geography, :origin_label, :dest::geography, :dest_label, :departure,
                     :departure::timestamptz + make_interval(secs => :duration),
                     ST_Simplify(ST_GeomFromEWKT(:route), :tol), ST_Simplify(ST_GeomFromEWKT(:route), :tol),
                     :distance, :duration, :toll, :seats, :seats, :detour, :price, :cap, :cost, :instant, :comment)
             RETURNING id',
            [
                'driver' => $data['driver_id'],
                'car' => $data['car_id'],
                'origin' => $data['origin']->wkt(),
                'origin_label' => $data['origin_label'],
                'dest' => $data['dest']->wkt(),
                'dest_label' => $data['dest_label'],
                'departure' => $data['departure_at']->format(DATE_ATOM),
                'route' => $route->wktM(),
                'tol' => self::SIMPLIFY_DEG,
                'distance' => (int) round($route->distanceM),
                'duration' => (int) round($route->durationS),
                'toll' => (int) round($route->tollM),
                'seats' => $data['seats'],
                'detour' => $data['max_detour_s'],
                'price' => $data['price'],
                'cap' => $data['price_cap'],
                'cost' => json_encode($data['cost'], JSON_UNESCAPED_UNICODE),
                'instant' => $data['instant_booking'] ? 'true' : 'false',
                'comment' => $data['comment'],
            ],
        );
    }

    /**
     * Города на маршруте со временем проезда — узлы для пересадок. Радиус растёт
     * с населением: трасса обходит большой город дальше от его центра
     * (М-11 проходит в 9 км от центра Твери). Формула та же, что у «гибкого»
     * поиска по городу — Places::flexRadius.
     */
    public function rebuildHubs(string $tripId): void
    {
        $this->db->executeStatement('DELETE FROM trip_hubs WHERE trip_id = ?', [$tripId]);
        $this->db->executeStatement(
            'INSERT INTO trip_hubs (trip_id, place_id, seq, offset_s, fraction, distance_m)
             SELECT trip_id, place_id, row_number() OVER (ORDER BY fraction), offset_s, fraction, distance_m
               FROM (
                 SELECT t.id AS trip_id, p.id AS place_id,
                        ST_LineLocatePoint(ST_Force2D(t.route), p.point::geometry) AS fraction,
                        ST_InterpolatePoint(t.route, p.point::geometry)::int AS offset_s,
                        ST_Distance(t.route_g, p.point)::int AS distance_m
                   FROM trips t
                   JOIN places p
                     ON p.population >= 10000
                    AND ST_DWithin(t.route_g, p.point, LEAST(15000, 3000 + sqrt(p.population) * 20))
                  WHERE t.id = :trip
               ) hubs',
            ['trip' => $tripId],
        );
    }

    /** @return array<string, mixed>|null */
    public function find(string $id): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT ' . $this->columns() . ' FROM trips t JOIN users u ON u.id = t.driver_id JOIN cars c ON c.id = t.car_id WHERE t.id = ?',
            [$id],
        );

        return $row === false ? null : $row;
    }

    /**
     * Несколько поездок разом, с огрублённым маршрутом (~200 м) — для списков и
     * мини-карт выдачи поиска.
     *
     * @param list<string> $ids
     * @return array<string, array<string, mixed>>
     */
    public function findMany(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $columns = str_replace(
            'ST_AsEncodedPolyline(ST_Force2D(t.route), 6)',
            'ST_AsEncodedPolyline(ST_Simplify(ST_Force2D(t.route), 0.002), 6)',
            $this->columns(),
        );
        $rows = $this->db->fetchAllAssociative(
            'SELECT ' . $columns . ' FROM trips t JOIN users u ON u.id = t.driver_id JOIN cars c ON c.id = t.car_id WHERE t.id IN (?)',
            [$ids],
            [\Doctrine\DBAL\ArrayParameterType::STRING],
        );
        $out = [];
        foreach ($rows as $row) {
            $out[(string) $row['id']] = $row;
        }

        return $out;
    }

    /**
     * Точки маршрута через каждые `$stepS` секунд пути (для погоды).
     *
     * @return list<array{point: \App\Domain\Geo\Point, offset: float}>
     */
    public function samples(string $tripId, int $stepS): array
    {
        $rows = $this->db->fetchAllAssociative(
            'SELECT m, ST_Y(p) AS lat, ST_X(p) AS lon
               FROM trips t,
                    LATERAL (SELECT generate_series(0, t.duration_s, :step) AS m
                             UNION SELECT t.duration_s) s,
                    LATERAL (SELECT ST_GeometryN(ST_LocateAlong(t.route, LEAST(s.m, ST_M(ST_EndPoint(t.route)))), 1) AS p) x
              WHERE t.id = :id AND x.p IS NOT NULL
              ORDER BY m',
            ['id' => $tripId, 'step' => $stepS],
        );

        return array_map(static fn (array $r): array => [
            'point' => new \App\Domain\Geo\Point((float) $r['lat'], (float) $r['lon']),
            'offset' => (float) $r['m'],
        ], $rows);
    }

    /** @return list<array<string, mixed>> */
    public function hubs(string $tripId): array
    {
        $locale = $this->translator->locale();

        return array_map(static fn (array $r): array => [
            'place_id' => (int) $r['place_id'],
            'name' => $r['name'],
            'region' => $r['region'],
            'offset_s' => (int) $r['offset_s'],
            'distance_m' => (int) $r['distance_m'],
        ], $this->db->fetchAllAssociative(
            'SELECT h.place_id, h.offset_s, h.distance_m,
                    ' . Places::nameSql('p', $locale) . ' AS name, ' . Places::nameSql('p', $locale, 'region') . ' AS region
               FROM trip_hubs h JOIN places p ON p.id = h.place_id
              WHERE h.trip_id = ? ORDER BY h.seq',
            [$tripId],
        ));
    }

    /**
     * Подтверждённые остановки поездки в порядке следования.
     *
     * @return list<array<string, mixed>>
     */
    public function stops(string $tripId): array
    {
        $rows = $this->db->fetchAllAssociative(
            "SELECT b.id AS booking_id, b.passenger_id, u.name, u.avatar_seed, u.avatar_path, b.seats, b.status,
                    b.pickup_label, b.pickup_kind, b.pickup_offset_s,
                    ST_Y(b.pickup::geometry) AS pickup_lat, ST_X(b.pickup::geometry) AS pickup_lon,
                    b.dropoff_label, b.dropoff_kind, b.dropoff_offset_s,
                    ST_Y(b.dropoff::geometry) AS dropoff_lat, ST_X(b.dropoff::geometry) AS dropoff_lon
               FROM bookings b JOIN users u ON u.id = b.passenger_id
              WHERE b.trip_id = ? AND b.status IN ('confirmed', 'completed')",
            [$tripId],
        );
        $stops = [];
        foreach ($rows as $r) {
            foreach (['pickup', 'dropoff'] as $type) {
                $stops[] = [
                    'type' => $type,
                    'booking_id' => $r['booking_id'],
                    'passenger' => ['id' => $r['passenger_id'], 'name' => $r['name'], 'avatar_seed' => $r['avatar_seed'], 'avatar_url' => Avatars::url($r['avatar_path'])],
                    'seats' => (int) $r['seats'],
                    'label' => $r["{$type}_label"],
                    'kind' => $r["{$type}_kind"],
                    'offset_s' => (int) $r["{$type}_offset_s"],
                    'point' => ['lat' => (float) $r["{$type}_lat"], 'lon' => (float) $r["{$type}_lon"]],
                ];
            }
        }
        usort($stops, static fn (array $a, array $b): int => $a['offset_s'] <=> $b['offset_s']);

        return $stops;
    }

    /** @return list<array<string, mixed>> */
    public function ofDriver(string $driverId, bool $upcoming): array
    {
        return $this->db->fetchAllAssociative(
            'SELECT ' . $this->columns() . ",
                    (SELECT count(*) FROM bookings b WHERE b.trip_id = t.id AND b.status = 'pending') AS pending_count
               FROM trips t JOIN users u ON u.id = t.driver_id JOIN cars c ON c.id = t.car_id
              WHERE t.driver_id = :driver
                AND " . ($upcoming
                    ? "t.status IN ('published', 'in_progress') AND t.arrival_at > now() - interval '6 hours'"
                    : "(t.status IN ('completed', 'cancelled') OR t.arrival_at <= now() - interval '6 hours')") . '
              ORDER BY t.departure_at ' . ($upcoming ? 'ASC' : 'DESC') . '
              LIMIT 50',
            ['driver' => $driverId],
        );
    }

    public function setStatus(string $id, string $status): void
    {
        $extra = match ($status) {
            'in_progress' => ', started_at = now()',
            'completed', 'cancelled' => ', finished_at = now()',
            default => '',
        };
        $this->db->executeStatement("UPDATE trips SET status = ?{$extra} WHERE id = ?", [$status, $id]);
    }

    /**
     * Публичное представление поездки.
     *
     * @param array<string, mixed> $row строка find()/ofDriver()
     * @return array<string, mixed>
     */
    public static function present(array $row): array
    {
        return [
            'id' => $row['id'],
            'status' => $row['status'],
            'origin' => ['label' => $row['origin_label_l'] ?? $row['origin_label'], 'point' => ['lat' => (float) $row['origin_lat'], 'lon' => (float) $row['origin_lon']]],
            'dest' => ['label' => $row['dest_label_l'] ?? $row['dest_label'], 'point' => ['lat' => (float) $row['dest_lat'], 'lon' => (float) $row['dest_lon']]],
            'departure_at' => self::iso($row['departure_at']),
            'arrival_at' => self::iso($row['arrival_at']),
            'distance_m' => (int) $row['distance_m'],
            'duration_s' => (int) $row['duration_s'],
            'toll_m' => (int) $row['toll_m'],
            'seats_total' => (int) $row['seats_total'],
            'seats_free' => (int) $row['seats_free'],
            'max_detour_s' => (int) $row['max_detour_s'],
            'price' => (int) $row['price'],
            'price_cap' => (int) $row['price_cap'],
            'cost' => json_decode((string) $row['cost'], true),
            'instant_booking' => (bool) $row['instant_booking'],
            'comment' => $row['comment'],
            'polyline' => $row['polyline'],
            'driver' => [
                'id' => $row['driver_id'],
                'name' => $row['driver_name'],
                'avatar_seed' => $row['driver_seed'],
                'avatar_url' => Avatars::url($row['driver_avatar'] ?? null),
                'rating' => $row['driver_rating'] === null ? null : (float) $row['driver_rating'],
                'reviews_count' => (int) $row['driver_reviews'],
                'prefs' => json_decode((string) $row['driver_prefs'], true) ?: new \stdClass(),
            ],
            'car' => [
                'id' => $row['car_id'],
                'brand' => $row['car_brand'],
                'model' => $row['car_model'],
                'color' => $row['car_color'],
                'fuel' => $row['car_fuel'],
                'consumption' => (float) $row['car_consumption'],
            ],
            'pending_count' => isset($row['pending_count']) ? (int) $row['pending_count'] : null,
        ];
    }

    public static function iso(mixed $value): ?string
    {
        return $value === null ? null : (new \DateTimeImmutable((string) $value))->format(DATE_ATOM);
    }
}
