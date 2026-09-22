<?php

declare(strict_types=1);

namespace App\Domain\Matching;

use App\Domain\Geo\Point;
use App\Domain\Geocoding\Places;
use App\Domain\Pricing\PriceCalculator;
use App\Domain\Routing\Valhalla;
use App\I18n\Latin;
use App\I18n\Translator;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;

/**
 * Поиск по маршруту: какие поездки проходят мимо пассажира и как его забрать.
 *
 * 1. Префильтр PostGIS: маршрут проходит рядом с A и B, A раньше B.
 * 2. Якоря на маршруте ±Δ вокруг A и B (InsertionPlanner) — точки из M-координаты.
 * 3. Кандидаты точек посадки: сама точка пассажира и точки остановки OSM
 *    у маршрута (до 1.5 км — у съездов) — в пешей доступности, а если пассажир искал
 *    целый город, то в его радиусе (доберётся городским транспортом).
 * 4. Время пешком — одна матрица Valhalla (pedestrian) на сторону;
 *    крюк водителя — по матрице (auto) на каждую поездку, параллельно.
 * 5. Лучший план вставки, время посадки/высадки, честная цена отрезка.
 */
final readonly class TripMatcher
{
    /**
     * Запас окна крюка до и после кандидатов посадки, с. Съезды на магистралях
     * бывают раз в 20–30 км — окно должно их захватить.
     */
    public const float ANCHOR_WINDOW_S = 900.0;

    /** Точки остановки ищутся не дальше этого от пассажира (по прямой), м. */
    public const int STOP_WALK_RADIUS_M = 1200;

    /**
     * …и не дальше этого от маршрута водителя, м. С запасом: у магистрали точки
     * стоят у съездов, в сотнях метров от самой трассы. Удобна ли точка на деле,
     * решает матрица времени — крюк к неудобной окажется слишком большим.
     */
    public const int STOP_ROUTE_RADIUS_M = 1500;

    /** Вариантов посадки на поездку, включая «от двери». */
    public const int MAX_OPTIONS = 8;

    /** Предел радиуса префильтра по крюку водителя, м. */
    private const int MAX_RADIUS_M = 20000;

    /** Предел «гибкого» радиуса при поиске по городу, м. */
    public const int MAX_FLEX_RADIUS_M = 15000;

    /** Дальше этого до точки посадки — уже не пешком, а городским транспортом, м. */
    private const int WALK_LIMIT_M = 1500;

    /** Точек посадки на поездку для каждой стороны. */
    private const int STOPS_PER_TRIP = 12;

    /** Кандидаты разносятся вдоль маршрута: не больше одного на столько метров пути. */
    private const int STOP_SPREAD_M = 2000;

    public function __construct(private Connection $db, private Valhalla $valhalla, private Places $places, private Translator $translator)
    {
    }

    /**
     * @param array{pickup: string, dropoff: string}|null $forced только эти варианты (бронирование выбранного)
     * @param int $aRadius радиус, в котором пассажир готов сесть: пешком (1200 м) или весь город (Places::flexRadius)
     * @return list<array<string, mixed>>
     */
    public function search(
        Point $a,
        Point $b,
        string $aLabel,
        string $bLabel,
        DateTimeImmutable $from,
        DateTimeImmutable $to,
        int $seats,
        ?string $viewerId = null,
        ?string $onlyTripId = null,
        ?array $forced = null,
        int $aRadius = self::STOP_WALK_RADIUS_M,
        int $bRadius = self::STOP_WALK_RADIUS_M,
    ): array {
        $aRadius = max(self::STOP_WALK_RADIUS_M, min(self::MAX_FLEX_RADIUS_M, $aRadius));
        $bRadius = max(self::STOP_WALK_RADIUS_M, min(self::MAX_FLEX_RADIUS_M, $bRadius));
        $rows = $this->candidates($a, $b, $from, $to, $seats, $viewerId, $onlyTripId, $aRadius, $bRadius);
        if ($rows === []) {
            return [];
        }

        $stopsA = $this->stopsAlong($a, $aRadius, array_keys($rows));
        $stopsB = $this->stopsAlong($b, $bRadius, array_keys($rows));

        $windows = [];
        foreach ($rows as $id => $row) {
            $windows[$id] = self::windows($row, $stopsA['mByTrip'][$id] ?? [], $stopsB['mByTrip'][$id] ?? []);
        }
        $anchors = $this->anchorPoints($windows);

        $accessA = $this->accessTimes($a, $stopsA, fromPassenger: true);
        $accessB = $this->accessTimes($b, $stopsB, fromPassenger: false);

        $jobs = [];
        $options = [];
        foreach ($rows as $id => $row) {
            if (!isset($anchors[$id])) {
                continue;
            }
            $pickups = self::options($a, $stopsA['byTrip'][$id] ?? [], $stopsA['stops'], $accessA, $forced['pickup'] ?? null);
            $dropoffs = self::options($b, $stopsB['byTrip'][$id] ?? [], $stopsB['stops'], $accessB, $forced['dropoff'] ?? null);
            if ($pickups === [] || $dropoffs === []) {
                continue;
            }
            $options[$id] = [$pickups, $dropoffs];
            $points = static fn (array $list): array => array_map(static fn (Option $o): Point => $o->point, $list);
            $an = $anchors[$id];
            if ($windows[$id]['overlap']) {
                // Короткий отрезок: нужна и дорога «посадка → высадка» — одна общая матрица.
                $jobs[$id . '|all'] = [
                    'sources' => [$an['a_minus'], $an['b_minus'], ...$points($pickups), ...$points($dropoffs)],
                    'targets' => [$an['a_plus'], $an['b_plus'], ...$points($pickups), ...$points($dropoffs)],
                    'costing' => 'auto',
                ];
            } else {
                // Посадка и высадка далеко: две локальные матрицы. Общая включала бы
                // пары «Клин → Петербург», а Valhalla ограничивает матрицу 400 км.
                $jobs[$id . '|p'] = [
                    'sources' => [$an['a_minus'], ...$points($pickups)],
                    'targets' => [$an['a_plus'], ...$points($pickups)],
                    'costing' => 'auto',
                ];
                $jobs[$id . '|d'] = [
                    'sources' => [$an['b_minus'], ...$points($dropoffs)],
                    'targets' => [$an['b_plus'], ...$points($dropoffs)],
                    'costing' => 'auto',
                ];
            }
        }
        $results = $this->valhalla->matrices($jobs);

        $matches = [];
        foreach ($options as $id => [$pickups, $dropoffs]) {
            $matrix = $windows[$id]['overlap']
                ? $results[$id . '|all'] ?? null
                : self::combine($results[$id . '|p'] ?? null, $results[$id . '|d'] ?? null, count($pickups), count($dropoffs));
            if ($matrix === null) {
                continue;
            }
            $row = $rows[$id];
            $w = $windows[$id];
            $plan = InsertionPlanner::best(
                $pickups,
                $dropoffs,
                $matrix,
                $w['a_minus'],
                $w['b_minus'],
                $w['overlap'],
                (int) $row['seats_total'] - (int) $row['seats_free'],
                (float) $row['max_detour_s'],
            );
            if ($plan === null) {
                continue;
            }

            $departure = new DateTimeImmutable((string) $row['departure_at']);
            $pickupAt = $departure->modify('+' . (int) round($plan->pickupAtS) . ' seconds');
            if ($pickupAt < $from || $pickupAt >= $to) {
                continue;
            }
            $dropoffAt = $departure->modify('+' . (int) round($plan->dropoffAtS) . ' seconds');
            $segmentM = max(0.0, ((float) $row['fb'] - (float) $row['fa']) * (float) $row['distance_m']);

            $matches[] = [
                'trip_id' => $id,
                'pickup' => $this->describe($plan->pickup, $aLabel) + [
                    'at' => $pickupAt->format(DATE_ATOM),
                    'offset_s' => (int) round($plan->pickupAtS),
                ],
                'dropoff' => $this->describe($plan->dropoff, $bLabel) + [
                    'at' => $dropoffAt->format(DATE_ATOM),
                    'offset_s' => (int) round($plan->dropoffAtS),
                ],
                'arrive_at' => $dropoffAt->modify('+' . (int) round($plan->dropoff->walkS) . ' seconds')->format(DATE_ATOM),
                'detour_s' => (int) round($plan->detourS),
                'detour_m' => (int) round($plan->detourM),
                'segment_m' => (int) round($segmentM),
                'price' => PriceCalculator::passengerPrice(
                    (int) $row['price'],
                    (float) $row['distance_m'],
                    $segmentM,
                    (float) $row['rub_per_km'],
                    $plan->detourM / 1000,
                    $seats,
                ),
            ];
        }

        usort($matches, static fn (array $x, array $y): int => $x['pickup']['at'] <=> $y['pickup']['at']);

        return $matches;
    }

    /**
     * Две локальные матрицы → раскладка InsertionPlanner
     * (источники [Pa−, Pb−, посадки…, высадки…], цели [Pa+, Pb+, посадки…, высадки…]).
     * Перекрёстные ячейки «посадка ↔ высадка» не нужны и остаются пустыми.
     *
     * @param list<list<array{time: float, distance: float}|null>>|null $pm источники [Pa−, посадки…], цели [Pa+, посадки…]
     * @param list<list<array{time: float, distance: float}|null>>|null $dm источники [Pb−, высадки…], цели [Pb+, высадки…]
     * @return list<list<array{time: float, distance: float}|null>>|null
     */
    public static function combine(?array $pm, ?array $dm, int $n, int $m): ?array
    {
        if ($pm === null || $dm === null) {
            return null;
        }
        $size = 2 + $n + $m;
        $out = array_fill(0, $size, array_fill(0, $size, null));
        $out[0][0] = $pm[0][0] ?? null;
        $out[1][1] = $dm[0][0] ?? null;
        for ($i = 0; $i < $n; $i++) {
            $out[0][2 + $i] = $pm[0][1 + $i] ?? null;
            $out[2 + $i][0] = $pm[1 + $i][0] ?? null;
        }
        for ($j = 0; $j < $m; $j++) {
            $out[1][2 + $n + $j] = $dm[0][1 + $j] ?? null;
            $out[2 + $n + $j][1] = $dm[1 + $j][0] ?? null;
        }

        return $out;
    }

    /** @return array<string, array<string, mixed>> строки поездок по id */
    private function candidates(Point $a, Point $b, DateTimeImmutable $from, DateTimeImmutable $to, int $seats, ?string $viewerId, ?string $onlyTripId, int $aRadius, int $bRadius): array
    {
        $rows = $this->db->fetchAllAssociative(
            "SELECT t.id, t.departure_at, t.duration_s, t.distance_m, t.max_detour_s, t.seats_total, t.seats_free,
                    t.price, (t.cost->>'rub_per_km')::float AS rub_per_km,
                    ST_LineLocatePoint(ST_Force2D(t.route), :a::geometry) AS fa,
                    ST_LineLocatePoint(ST_Force2D(t.route), :b::geometry) AS fb,
                    ST_InterpolatePoint(t.route, :a::geometry) AS ma,
                    ST_InterpolatePoint(t.route, :b::geometry) AS mb,
                    ARRAY(
                        SELECT o FROM (
                            SELECT pickup_offset_s AS o FROM bookings WHERE trip_id = t.id AND status = 'confirmed'
                            UNION ALL
                            SELECT dropoff_offset_s FROM bookings WHERE trip_id = t.id AND status = 'confirmed'
                        ) w ORDER BY o
                    ) AS waypoints
               FROM trips t
              WHERE t.status = 'published'
                AND t.seats_free >= :seats
                AND t.departure_at < :to
                AND t.arrival_at > :from
                AND (CAST(:viewer AS uuid) IS NULL OR t.driver_id <> CAST(:viewer AS uuid))
                AND (CAST(:trip AS uuid) IS NULL OR t.id = CAST(:trip AS uuid))
                -- Постоянный радиус использует индекс, точный уточняет: водитель
                -- доедет (крюк) или пассажир дойдёт/доедет по городу (радиус стороны).
                AND ST_DWithin(t.route_g, :a::geography, GREATEST(:max_radius, :ra + 300))
                AND ST_DWithin(t.route_g, :b::geography, GREATEST(:max_radius, :rb + 300))
                AND ST_Distance(t.route_g, :a::geography) <= GREATEST(LEAST(:max_radius, t.max_detour_s * 6 + :walk), :ra + 300)
                AND ST_Distance(t.route_g, :b::geography) <= GREATEST(LEAST(:max_radius, t.max_detour_s * 6 + :walk), :rb + 300)
              ORDER BY t.departure_at
              LIMIT 40",
            [
                'a' => $a->wkt(),
                'b' => $b->wkt(),
                'seats' => $seats,
                'from' => $from->modify('-12 hours')->format(DATE_ATOM),
                'to' => $to->format(DATE_ATOM),
                'viewer' => $viewerId,
                'trip' => $onlyTripId,
                'max_radius' => self::MAX_RADIUS_M,
                'walk' => self::STOP_WALK_RADIUS_M,
                'ra' => $aRadius,
                'rb' => $bRadius,
            ],
        );

        $out = [];
        foreach ($rows as $row) {
            // Направление: пассажир садится раньше, чем выходит.
            if ((float) $row['fb'] - (float) $row['fa'] <= 0.0005) {
                continue;
            }
            $row['waypoints'] = self::pgIntArray((string) $row['waypoints']);
            $out[(string) $row['id']] = $row;
        }

        return $out;
    }

    /**
     * Окна крюка: от самого раннего до самого позднего кандидата посадки (по
     * M-координате их проекций на маршрут) с запасом Δ, но не за соседние
     * подтверждённые остановки — маршрут водителя обязан пройти через них.
     * Окно вокруг одной лишь точки пассажира не годится: кандидаты при поиске
     * по городу разбросаны по трассе на ±15 км, и путь к ним выходил бы за якорь.
     *
     * @param array<string, mixed> $row
     * @param list<float> $aMs M-координаты кандидатов посадки
     * @param list<float> $bMs то же для высадки
     * @return array{a_minus: float, a_plus: float, b_minus: float, b_plus: float, overlap: bool}
     */
    public static function windows(array $row, array $aMs = [], array $bMs = []): array
    {
        $ma = (float) $row['ma'];
        $mb = (float) $row['mb'];
        $end = (float) $row['duration_s'];
        $waypoints = array_map('floatval', $row['waypoints']);

        // Старт — только нижняя граница окна, финиш — только верхняя: пассажир,
        // который едет до самого конца, проецируется ровно в финиш, и «финиш как
        // предыдущая остановка» схлопнул бы окно высадки в точку.
        $prev = static fn (float $m): float => max([0.0, ...array_filter($waypoints, static fn (float $s): bool => $s <= $m)]);
        $next = static fn (float $m): float => min([$end, ...array_filter($waypoints, static fn (float $s): bool => $s >= $m)]);

        $aMinus = max(min([$ma, ...$aMs]) - self::ANCHOR_WINDOW_S, $prev($ma));
        $aPlus = min(max([$ma, ...$aMs]) + self::ANCHOR_WINDOW_S, $next($ma));
        $bMinus = max(min([$mb, ...$bMs]) - self::ANCHOR_WINDOW_S, $prev($mb));
        $bPlus = min(max([$mb, ...$bMs]) + self::ANCHOR_WINDOW_S, $next($mb));

        return [
            'a_minus' => $aMinus,
            'a_plus' => $aPlus,
            'b_minus' => $bMinus,
            'b_plus' => $bPlus,
            'overlap' => $aPlus >= $bMinus,
        ];
    }

    /**
     * Точки маршрута по M-координате — одним запросом на все поездки.
     *
     * @param array<string, array{a_minus: float, a_plus: float, b_minus: float, b_plus: float, overlap: bool}> $windows
     * @return array<string, array{a_minus: Point, a_plus: Point, b_minus: Point, b_plus: Point}>
     */
    private function anchorPoints(array $windows): array
    {
        $values = [];
        $params = [];
        foreach ($windows as $id => $w) {
            foreach (['a_minus', 'a_plus', 'b_minus', 'b_plus'] as $key) {
                $values[] = '(?::uuid, ?, ?::float)';
                array_push($params, $id, $key, $w[$key]);
            }
        }
        $rows = $this->db->fetchAllAssociative(
            'SELECT v.trip_id, v.key, ST_Y(p.geom) AS lat, ST_X(p.geom) AS lon
               FROM (VALUES ' . implode(',', $values) . ') AS v(trip_id, key, m)
               JOIN trips t ON t.id = v.trip_id
               CROSS JOIN LATERAL (
                   SELECT COALESCE(
                       ST_GeometryN(ST_LocateAlong(t.route, v.m), 1),
                       -- M за пределами линии (округления) — ближайший конец.
                       CASE WHEN v.m <= 0 THEN ST_StartPoint(t.route) ELSE ST_EndPoint(t.route) END
                   ) AS geom
               ) p',
            $params,
        );

        $out = [];
        foreach ($rows as $row) {
            $out[(string) $row['trip_id']][(string) $row['key']] = new Point((float) $row['lat'], (float) $row['lon']);
        }

        return array_filter($out, static fn (array $a): bool => count($a) === 4);
    }

    /**
     * Точки остановки у маршрута каждой поездки в радиусе от пассажира.
     *
     * Маршрут сначала обрезается кругом радиуса — иначе проверка «≤ 300 м от
     * линии в 700 км» шла бы по всем точкам вокруг. Кандидаты разносятся вдоль
     * маршрута (не больше одной на 2 км пути): у закрытой магистрали вроде М-11
     * ближайшие к пассажиру точки часто стоят на параллельной дороге, и забрать
     * там можно только через далёкую развязку — нужна точка у съезда или АЗС на
     * самой трассе, а её ближайшие по прямой не покажут.
     *
     * @param list<string> $tripIds
     * @return array{stops: array<int, array{point: Point, kind: string, name: ?string, distance: float}>, byTrip: array<string, list<int>>, mByTrip: array<string, list<float>>}
     */
    private function stopsAlong(Point $p, int $radius, array $tripIds): array
    {
        $rows = $this->db->fetchAllAssociative(
            'SELECT x.trip_id, s.id, s.kind, s.name, s.lat, s.lon, s.distance, s.m
               FROM (
                   SELECT t.id AS trip_id, t.route, t.distance_m,
                          ST_Intersection(ST_Force2D(t.route), ST_Buffer(:p::geography, :r)::geometry)::geography AS seg
                     FROM trips t WHERE t.id IN (:trips)
               ) x
               CROSS JOIN LATERAL (
                   SELECT id, kind, name, lat, lon, distance, m FROM (
                       SELECT DISTINCT ON (bin) *
                         FROM (
                             SELECT sp.id, sp.kind, sp.name,
                                    ST_Y(sp.point::geometry) AS lat, ST_X(sp.point::geometry) AS lon,
                                    ST_Distance(sp.point, :p::geography) AS distance,
                                    ST_InterpolatePoint(x.route, sp.point::geometry) AS m,
                                    floor(ST_LineLocatePoint(ST_Force2D(x.route), sp.point::geometry) * x.distance_m / :bin) AS bin,
                                    -- На трассе удобнее АЗС и площадки отдыха: к ним есть съезд.
                                    CASE sp.kind WHEN \'fuel\' THEN 0 WHEN \'rest_area\' THEN 0 WHEN \'bus_stop\' THEN 1 ELSE 2 END AS pref
                               FROM stop_points sp
                              WHERE ST_DWithin(sp.point, x.seg, :near)
                                AND ST_DWithin(sp.point, :p::geography, :r)
                         ) c
                        ORDER BY bin, pref, distance
                   ) spread
                   ORDER BY distance
                   LIMIT :per_trip
               ) s
              WHERE NOT ST_IsEmpty(x.seg::geometry)',
            [
                'p' => $p->wkt(),
                'r' => $radius,
                'trips' => $tripIds,
                'near' => self::STOP_ROUTE_RADIUS_M,
                'bin' => self::STOP_SPREAD_M,
                'per_trip' => self::STOPS_PER_TRIP,
            ],
            ['trips' => ArrayParameterType::STRING],
        );

        $stops = [];
        $byTrip = [];
        $mByTrip = [];
        foreach ($rows as $row) {
            $id = (int) $row['id'];
            $stops[$id] ??= [
                'point' => new Point((float) $row['lat'], (float) $row['lon']),
                'kind' => (string) $row['kind'],
                'name' => $row['name'],
                'distance' => (float) $row['distance'],
            ];
            $byTrip[(string) $row['trip_id']][] = $id;
            $mByTrip[(string) $row['trip_id']][] = (float) $row['m'];
        }

        return ['stops' => $stops, 'byTrip' => $byTrip, 'mByTrip' => $mByTrip];
    }

    /**
     * Как пассажир доберётся до каждой точки (или от неё до цели). Ближние —
     * пешком по матрице Valhalla; дальние (поиск по городу) — оценка поездки
     * на городском транспорте: ожидание + путь со средней скоростью ~20 км/ч.
     *
     * @param array{stops: array<int, array{point: Point, kind: string, name: ?string, distance: float}>, byTrip: array<string, list<int>>, mByTrip: array<string, list<float>>} $found
     * @return array<int, array{time: float, distance: float, mode: string}>
     */
    private function accessTimes(Point $passenger, array $found, bool $fromPassenger): array
    {
        $out = [];
        $walkIds = [];
        foreach ($found['stops'] as $id => $stop) {
            if ($stop['distance'] <= self::WALK_LIMIT_M) {
                $walkIds[] = $id;
            } else {
                $road = $stop['distance'] * 1.3;
                $out[$id] = ['time' => 480 + $road / 6.0, 'distance' => $road, 'mode' => 'transit'];
            }
        }
        if ($walkIds === []) {
            return $out;
        }

        $points = array_map(static fn (int $id): Point => $found['stops'][$id]['point'], $walkIds);
        try {
            $matrix = $fromPassenger
                ? $this->valhalla->matrix([$passenger], $points, 'pedestrian')[0]
                : array_map(static fn (array $row): ?array => $row[0], $this->valhalla->matrix($points, [$passenger], 'pedestrian'));
        } catch (\Throwable) {
            $matrix = [];
        }
        foreach ($walkIds as $i => $id) {
            $cell = $matrix[$i] ?? null;
            if ($cell === null) {
                // Valhalla не ответила — оценка по прямой с коэффициентом извилистости.
                $m = $found['stops'][$id]['distance'] * 1.3;
                $cell = ['time' => $m / 1.3, 'distance' => $m];
            }
            $out[$id] = $cell + ['mode' => 'walk'];
        }

        return $out;
    }

    /**
     * Варианты для одной поездки: «от двери» и ближайшие по времени точки
     * остановки у её маршрута.
     *
     * @param list<int> $stopIds
     * @param array<int, array{point: Point, kind: string, name: ?string, distance: float}> $stops
     * @param array<int, array{time: float, distance: float, mode: string}> $access
     * @return list<Option>
     */
    private static function options(Point $passenger, array $stopIds, array $stops, array $access, ?string $forced): array
    {
        $list = [new Option('door', $passenger, 'door', null, 0.0, 0.0)];
        foreach ($stopIds as $id) {
            $a = $access[$id] ?? null;
            if ($a === null) {
                continue;
            }
            $option = new Option('stop:' . $id, $stops[$id]['point'], $stops[$id]['kind'], $stops[$id]['name'], $a['time'], $a['distance'], $a['mode']);
            if (!$option->tooFar()) {
                $list[] = $option;
            }
        }
        if ($forced !== null) {
            return array_values(array_filter($list, static fn (Option $o): bool => $o->key === $forced));
        }
        usort($list, static fn (Option $x, Option $y): int => $x->walkS <=> $y->walkS);

        return array_slice($list, 0, self::MAX_OPTIONS);
    }

    /** @return array<string, mixed> */
    private function describe(Option $option, string $passengerLabel): array
    {
        if ($option->key === 'door') {
            $label = $passengerLabel;
            $near = null;
        } else {
            // Подпись — на языке запроса; при бронировании она сохраняется в брони как есть.
            // Названия точек в OSM по-русски — английской версии их пишем латиницей.
            $name = $option->name;
            if ($name !== null && $this->translator->locale() === 'en') {
                $name = Latin::transliterate($name);
            }
            $label = $name !== null && $name !== ''
                ? $this->translator->t('stop.named', ['kind' => $this->translator->t('stop.' . $option->kind), 'name' => $name])
                : $this->translator->t('stop.' . $option->kind);
            $near = $this->places->nearest($option->point, 5000)['name'] ?? null;
        }

        return [
            'key' => $option->key,
            'kind' => $option->kind,
            'label' => $label,
            'near' => $near,
            'point' => $option->point->jsonSerialize(),
            'walk_s' => (int) round($option->walkS),
            'walk_m' => (int) round($option->walkM),
            'access' => $option->mode,
        ];
    }

    /** @return list<int> */
    private static function pgIntArray(string $raw): array
    {
        $raw = trim($raw, '{}');

        return $raw === '' ? [] : array_map('intval', explode(',', $raw));
    }
}
