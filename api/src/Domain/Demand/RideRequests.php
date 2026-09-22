<?php

declare(strict_types=1);

namespace App\Domain\Demand;

use App\Domain\Geo\Point;
use App\Domain\Geocoding\Places;
use App\I18n\Translator;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;

/** Запросы попуток: «мне нужно из A в B в это время». */
final readonly class RideRequests
{
    public function __construct(private Connection $db, private Translator $translator)
    {
    }

    /** @param array{distance_m: int, duration_s: int, price: int, price_min: int, price_max: int, polyline: string}|null $estimate */
    public function create(string $passengerId, Point $origin, string $originLabel, int $originRadius, Point $dest, string $destLabel, int $destRadius, DateTimeImmutable $from, DateTimeImmutable $to, int $seats, ?string $comment = null, ?array $estimate = null): string
    {
        return (string) $this->db->fetchOne(
            'INSERT INTO ride_requests (passenger_id, origin, origin_label, origin_radius, dest, dest_label, dest_radius, window_start, window_end, seats,
                                        comment, est_price, est_distance_m, est_duration_s)
             VALUES (?, ?::geography, ?, ?, ?::geography, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
            [
                $passengerId, $origin->wkt(), $originLabel, $originRadius, $dest->wkt(), $destLabel, $destRadius,
                $from->format(DATE_ATOM), $to->format(DATE_ATOM), $seats,
                $comment, $estimate['price'] ?? null, $estimate['distance_m'] ?? null, $estimate['duration_s'] ?? null,
            ],
        );
    }

    /** @return array<string, mixed>|null */
    public function find(string $id): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT id, passenger_id, status, origin_label, dest_label, origin_radius, dest_radius, window_start, window_end, seats,
                    ST_Y(origin::geometry) AS olat, ST_X(origin::geometry) AS olon,
                    ST_Y(dest::geometry) AS dlat, ST_X(dest::geometry) AS dlon
               FROM ride_requests WHERE id = ?',
            [$id],
        );

        return $row === false ? null : $row;
    }

    /** @return list<array<string, mixed>> */
    public function ofUser(string $passengerId): array
    {
        $rows = $this->db->fetchAllAssociative(
            "SELECT r.*, ST_Y(r.origin::geometry) AS olat, ST_X(r.origin::geometry) AS olon,
                    ST_Y(r.dest::geometry) AS dlat, ST_X(r.dest::geometry) AS dlon,
                    COALESCE(json_agg(json_build_object('trip_id', m.trip_id, 'detour_s', m.detour_s, 'source', m.source,
                                      'departure_at', t.departure_at, 'driver', u.name))
                             FILTER (WHERE m.trip_id IS NOT NULL AND t.status = 'published'), '[]') AS matches
               FROM ride_requests r
               LEFT JOIN request_matches m ON m.request_id = r.id
               LEFT JOIN trips t ON t.id = m.trip_id
               LEFT JOIN users u ON u.id = t.driver_id
              WHERE r.passenger_id = ?
              GROUP BY r.id
              ORDER BY r.status = 'open' DESC, r.window_start DESC
              LIMIT 50",
            [$passengerId],
        );

        return array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'status' => $r['status'],
            'origin' => ['label' => $r['origin_label'], 'point' => ['lat' => (float) $r['olat'], 'lon' => (float) $r['olon']], 'radius_m' => (int) $r['origin_radius']],
            'dest' => ['label' => $r['dest_label'], 'point' => ['lat' => (float) $r['dlat'], 'lon' => (float) $r['dlon']], 'radius_m' => (int) $r['dest_radius']],
            'window_start' => (new DateTimeImmutable((string) $r['window_start']))->format(DATE_ATOM),
            'window_end' => (new DateTimeImmutable((string) $r['window_end']))->format(DATE_ATOM),
            'seats' => (int) $r['seats'],
            'comment' => $r['comment'],
            'estimate' => $r['est_price'] === null ? null : [
                'price' => (int) $r['est_price'],
                'distance_m' => (int) $r['est_distance_m'],
                'duration_s' => (int) $r['est_duration_s'],
            ],
            'matches' => json_decode((string) $r['matches'], true),
            'created_at' => $r['created_at'],
        ], $rows);
    }

    public function close(string $id, string $passengerId): bool
    {
        return $this->db->executeStatement(
            "UPDATE ride_requests SET status = 'closed' WHERE id = ? AND passenger_id = ? AND status = 'open'",
            [$id, $passengerId],
        ) > 0;
    }

    /**
     * Открытые запросы, которые могут подойти к поездке: обе точки у маршрута,
     * направление совпадает, окно пересекается со временем в пути. Точный крюк
     * потом считает TripMatcher.
     *
     * @return list<array<string, mixed>>
     */
    public function openAlongTrip(string $tripId): array
    {
        return $this->db->fetchAllAssociative(
            "SELECT r.id, r.passenger_id, r.origin_label, r.dest_label, r.window_start, r.window_end, r.seats,
                    r.origin_radius, r.dest_radius,
                    ST_Y(r.origin::geometry) AS olat, ST_X(r.origin::geometry) AS olon,
                    ST_Y(r.dest::geometry) AS dlat, ST_X(r.dest::geometry) AS dlon
               FROM trips t
               JOIN ride_requests r
                 ON r.status = 'open'
                AND r.passenger_id <> t.driver_id
                AND r.seats <= t.seats_free
                AND r.window_end >= t.departure_at AND r.window_start <= t.arrival_at
                AND ST_DWithin(t.route_g, r.origin, GREATEST(:radius, r.origin_radius + 300))
                AND ST_DWithin(t.route_g, r.dest, GREATEST(:radius, r.dest_radius + 300))
                AND ST_LineLocatePoint(ST_Force2D(t.route), r.origin::geometry)
                  < ST_LineLocatePoint(ST_Force2D(t.route), r.dest::geometry)
              WHERE t.id = :trip
                AND NOT EXISTS (SELECT 1 FROM request_matches m WHERE m.request_id = r.id AND m.trip_id = t.id)",
            ['trip' => $tripId, 'radius' => 20000],
        );
    }

    /**
     * Открытые запросы вдоль ещё не опубликованного маршрута: так водитель
     * смотрит, кого он подобрал бы по дороге, до того как заводить поездку.
     * Крюка здесь нет — есть отклонение точек от маршрута (его считает PostGIS)
     * и доля общего пути; точный крюк посчитает TripMatcher после публикации.
     *
     * @param string $routeEwkt LINESTRINGM маршрута водителя (M — секунды от старта)
     * @return list<array<string, mixed>>
     */
    public function openAlongRoute(string $routeEwkt, DateTimeImmutable $from, DateTimeImmutable $to, int $seats, string $driverId, int $corridorM = 20000): array
    {
        $locale = $this->translator->locale();

        return $this->db->fetchAllAssociative(
            "WITH route AS (
                 SELECT ST_GeomFromEWKT(:route) AS m,
                        ST_Force2D(ST_GeomFromEWKT(:route)) AS line,
                        ST_Force2D(ST_GeomFromEWKT(:route))::geography AS g
             )
             SELECT r.id, r.passenger_id, r.window_start, r.window_end, r.seats,
                    " . Places::labelSql('r.origin_label', 'r.origin', $locale) . " AS origin_label,
                    " . Places::labelSql('r.dest_label', 'r.dest', $locale) . " AS dest_label,
                    r.origin_radius, r.dest_radius, r.comment, r.est_price, r.created_at,
                    ST_Y(r.origin::geometry) AS olat, ST_X(r.origin::geometry) AS olon,
                    ST_Y(r.dest::geometry) AS dlat, ST_X(r.dest::geometry) AS dlon,
                    u.name AS passenger_name, u.avatar_seed, u.avatar_path,
                    (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE target_id = r.passenger_id) AS rating,
                    (SELECT count(*) FROM reviews WHERE target_id = r.passenger_id) AS reviews_count,
                    (SELECT count(*) FROM bookings WHERE passenger_id = r.passenger_id AND status = 'completed') AS rides,
                    ST_Distance(route.g, r.origin) AS origin_off_m,
                    ST_Distance(route.g, r.dest) AS dest_off_m,
                    ST_InterpolatePoint(route.m, r.origin::geometry) AS pickup_s,
                    ST_InterpolatePoint(route.m, r.dest::geometry) AS dropoff_s,
                    ST_LineLocatePoint(route.line, r.origin::geometry) AS a_frac,
                    ST_LineLocatePoint(route.line, r.dest::geometry) AS b_frac
               FROM ride_requests r
               JOIN users u ON u.id = r.passenger_id
               CROSS JOIN route
              WHERE r.status = 'open'
                AND r.passenger_id <> :driver
                AND r.seats <= :seats
                AND r.window_end >= :from::timestamptz AND r.window_start <= :to::timestamptz
                AND ST_DWithin(route.g, r.origin, GREATEST(:corridor, r.origin_radius + 300))
                AND ST_DWithin(route.g, r.dest, GREATEST(:corridor, r.dest_radius + 300))
                AND ST_LineLocatePoint(route.line, r.origin::geometry)
                  < ST_LineLocatePoint(route.line, r.dest::geometry)
              LIMIT 40",
            [
                'route' => $routeEwkt,
                'driver' => $driverId,
                'seats' => $seats,
                'from' => $from->format(DATE_ATOM),
                'to' => $to->format(DATE_ATOM),
                'corridor' => $corridorM,
            ],
        );
    }

    public function hasMatch(string $requestId, string $tripId): bool
    {
        return (bool) $this->db->fetchOne(
            'SELECT 1 FROM request_matches WHERE request_id = ? AND trip_id = ?',
            [$requestId, $tripId],
        );
    }

    /** @return bool false — совпадение уже было записано (повторная доставка события) */
    public function recordMatch(string $requestId, string $tripId, int $detourS, string $source = 'auto'): bool
    {
        return $this->db->executeStatement(
            'INSERT INTO request_matches (request_id, trip_id, detour_s, source) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
            [$requestId, $tripId, $detourS, $source],
        ) > 0;
    }

    public function expireOld(): int
    {
        return $this->db->executeStatement("UPDATE ride_requests SET status = 'expired' WHERE status = 'open' AND window_end < now()");
    }

    /**
     * Карта спроса: откуда хотят уехать — шестиугольники с ребром 25 км в метрах
     * Web Mercator (на широте Москвы это ~14 км на местности): при обзоре
     * региона ячейки должны быть видны, а не сливаться в точки.
     *
     * @return list<array{geometry: array<string, mixed>, count: int}>
     */
    public function heatmap(DateTimeImmutable $from, DateTimeImmutable $to, int $cellM = 25000): array
    {
        $rows = $this->db->fetchAllAssociative(
            "WITH pts AS (
                 SELECT ST_Transform(origin::geometry, 3857) AS g
                   FROM ride_requests
                  WHERE status = 'open' AND window_end >= :from::timestamptz AND window_start <= :to::timestamptz
             ),
             bounds AS (SELECT ST_SetSRID(ST_Extent(g), 3857) AS b FROM pts)
             SELECT ST_AsGeoJSON(ST_Transform(h.geom, 4326), 5) AS geom, count(*) AS n
               FROM bounds
               CROSS JOIN LATERAL ST_HexagonGrid(:cell, bounds.b) h
               JOIN pts ON ST_Intersects(h.geom, pts.g)
              WHERE bounds.b IS NOT NULL
              GROUP BY h.geom",
            ['from' => $from->format(DATE_ATOM), 'to' => $to->format(DATE_ATOM), 'cell' => $cellM],
        );

        return array_map(static fn (array $r): array => [
            'geometry' => json_decode((string) $r['geom'], true),
            'count' => (int) $r['n'],
        ], $rows);
    }

    /**
     * Потоки между городами: спрос (запросы) против предложения (поездки,
     * проезжающие оба города в нужном порядке) — видно, где попуток не хватает.
     * Город заявки посчитан при записи (`request_hub`), слаг нужен ссылке на
     * страницу направления.
     *
     * @return list<array<string, mixed>>
     */
    public function flows(DateTimeImmutable $from, DateTimeImmutable $to): array
    {
        $locale = $this->translator->locale();
        $rows = $this->db->fetchAllAssociative(
            "WITH demand AS (
                 SELECT origin_place_id AS o_id, dest_place_id AS d_id, sum(seats) AS seats
                   FROM ride_requests
                  WHERE status = 'open'
                    AND window_end >= :from::timestamptz AND window_start <= :to::timestamptz
                    AND origin_place_id IS NOT NULL AND dest_place_id IS NOT NULL
                    AND origin_place_id <> dest_place_id
                  GROUP BY origin_place_id, dest_place_id
             ),
             -- Предложение сразу по всем парам городов: тот же счёт подзапросом
             -- на каждую пару стоил 200 мс, одним проходом — 5 мс.
             supply AS (
                 SELECT ho.place_id AS o_id, hd.place_id AS d_id, sum(t.seats_free) AS seats
                   FROM trips t
                   JOIN trip_hubs ho ON ho.trip_id = t.id
                   JOIN trip_hubs hd ON hd.trip_id = t.id AND hd.seq > ho.seq
                  WHERE t.status = 'published'
                    AND t.departure_at < :to::timestamptz AND t.arrival_at > :from::timestamptz
                  GROUP BY ho.place_id, hd.place_id
             )
             SELECT dm.seats, po.slug AS o_slug, pd.slug AS d_slug,
                    " . Places::nameSql('po', $locale) . ' AS o_name, ' . Places::nameSql('pd', $locale) . " AS d_name,
                    ST_Y(po.point::geometry) AS olat, ST_X(po.point::geometry) AS olon,
                    ST_Y(pd.point::geometry) AS dlat, ST_X(pd.point::geometry) AS dlon,
                    coalesce(sp.seats, 0) AS supply
               FROM demand dm
               JOIN places po ON po.id = dm.o_id
               JOIN places pd ON pd.id = dm.d_id
               LEFT JOIN supply sp ON sp.o_id = dm.o_id AND sp.d_id = dm.d_id
              ORDER BY dm.seats DESC
              LIMIT 60",
            ['from' => $from->format(DATE_ATOM), 'to' => $to->format(DATE_ATOM)],
        );

        return array_map(static fn (array $r): array => [
            'from' => ['name' => $r['o_name'], 'slug' => $r['o_slug'], 'point' => ['lat' => (float) $r['olat'], 'lon' => (float) $r['olon']]],
            'to' => ['name' => $r['d_name'], 'slug' => $r['d_slug'], 'point' => ['lat' => (float) $r['dlat'], 'lon' => (float) $r['dlon']]],
            'demand' => (int) $r['seats'],
            'supply' => (int) $r['supply'],
        ], $rows);
    }

    /**
     * Спрос по дням: сколько мест ищут на каждый день вперёд. Запрос с широким
     * окном попадает в каждый день, который окно закрывает, — водителю важно
     * не «когда создали заявку», а «когда человек готов ехать».
     *
     * @return list<array{date: string, seats: int}>
     */
    public function daily(DateTimeImmutable $from, int $days): array
    {
        $rows = $this->db->fetchAllAssociative(
            "SELECT to_char(g AT TIME ZONE 'Europe/Moscow', 'YYYY-MM-DD') AS day,
                    coalesce(sum(r.seats), 0) AS seats
               FROM generate_series(:from::timestamptz, :from::timestamptz + make_interval(days => :days - 1), interval '1 day') g
               LEFT JOIN ride_requests r
                 ON r.status = 'open'
                AND r.window_start < g + interval '1 day'
                AND r.window_end >= g
              GROUP BY g
              ORDER BY g",
            ['from' => $from->format(DATE_ATOM), 'days' => $days],
        );

        return array_map(static fn (array $r): array => [
            'date' => (string) $r['day'],
            'seats' => (int) $r['seats'],
        ], $rows);
    }

    /**
     * Сколько попутчиков ждёт вдоль уже опубликованных поездок водителя:
     * карта спроса начинается с того, что у него на руках.
     *
     * @return list<array<string, mixed>>
     */
    public function alongMyTrips(string $driverId, int $corridorM = 20000): array
    {
        $locale = $this->translator->locale();
        $rows = $this->db->fetchAllAssociative(
            'SELECT t.id, t.departure_at, t.seats_free,
                    ' . Places::labelSql('t.origin_label', 't.origin', $locale) . ' AS origin_label,
                    ' . Places::labelSql('t.dest_label', 't.dest', $locale) . " AS dest_label,
                    (SELECT count(*)
                       FROM ride_requests q
                      WHERE q.status = 'open'
                        AND q.passenger_id <> t.driver_id
                        AND q.seats <= t.seats_free
                        AND q.window_end >= t.departure_at AND q.window_start <= t.arrival_at
                        AND ST_DWithin(t.route_g, q.origin, GREATEST(:corridor, q.origin_radius + 300))
                        AND ST_DWithin(t.route_g, q.dest, GREATEST(:corridor, q.dest_radius + 300))
                        AND ST_LineLocatePoint(ST_Force2D(t.route), q.origin::geometry)
                          < ST_LineLocatePoint(ST_Force2D(t.route), q.dest::geometry)) AS waiting
               FROM trips t
              WHERE t.driver_id = :driver AND t.status = 'published' AND t.departure_at >= now()
              ORDER BY t.departure_at
              LIMIT 10",
            ['driver' => $driverId, 'corridor' => $corridorM],
        );

        return array_map(static fn (array $r): array => [
            'trip_id' => (string) $r['id'],
            'origin_label' => $r['origin_label'],
            'dest_label' => $r['dest_label'],
            'departure_at' => (new DateTimeImmutable((string) $r['departure_at']))->format(DATE_ATOM),
            'seats_free' => (int) $r['seats_free'],
            'waiting' => (int) $r['waiting'],
        ], $rows);
    }
}
