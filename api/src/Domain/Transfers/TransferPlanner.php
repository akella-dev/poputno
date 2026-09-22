<?php

declare(strict_types=1);

namespace App\Domain\Transfers;

use App\Domain\Geo\Point;
use App\Domain\Geocoding\Places;
use App\Domain\Matching\TripMatcher;
use App\I18n\Translator;
use DateTimeImmutable;
use Doctrine\DBAL\Connection as Db;

/**
 * Поездки с пересадкой, когда прямой попутки нет.
 *
 * 1. Связи CSA: соседние города на маршрутах всех поездок окна (trip_hubs),
 *    плюс виртуальные «A → первый город после A» для поездок, проходящих мимо A,
 *    и «последний город до B → B» для проходящих мимо B.
 * 2. ConnectionScan находит самое раннее прибытие; чтобы дать выбор, поиск
 *    повторяется без первой поездки предыдущего ответа.
 * 3. Каждое плечо проверяется тем же TripMatcher, что и прямой поиск: точка
 *    пересадки — место, где следующий водитель проезжает ближе всего к городу.
 */
final readonly class TransferPlanner
{
    /** Минимальный запас на пересадку, с. */
    public const int MIN_TRANSFER_S = 1200;

    /** Дольше этого ждать следующую машину не предлагаем, с. */
    public const int MAX_WAIT_S = 4 * 3600;

    public const int MAX_LEGS = 3;
    public const int MAX_JOURNEYS = 3;

    private const int RADIUS_M = 20000;

    public function __construct(private Db $db, private TripMatcher $matcher, private Translator $translator)
    {
    }

    /**
     * @param list<string> $excludeTrips поездки прямой выдачи — они не нужны как плечи
     * @return list<array<string, mixed>>
     */
    public function find(
        Point $a,
        Point $b,
        string $aLabel,
        string $bLabel,
        DateTimeImmutable $from,
        DateTimeImmutable $to,
        int $seats,
        ?string $viewerId,
        array $excludeTrips = [],
        int $aRadius = TripMatcher::STOP_WALK_RADIUS_M,
        int $bRadius = TripMatcher::STOP_WALK_RADIUS_M,
    ): array {
        $access = $this->passingNear($a, $from, $to, $seats, $viewerId, $aRadius);
        $egress = $this->passingNear($b, $from, $to, $seats, $viewerId, $bRadius);
        if ($access === [] || $egress === []) {
            return [];
        }
        $hubs = $this->hubsInWindow($from, $to, $seats, $viewerId);

        $journeys = [];
        $excluded = array_flip($excludeTrips);
        for ($attempt = 0; $attempt < self::MAX_JOURNEYS * 2 && count($journeys) < self::MAX_JOURNEYS; $attempt++) {
            $connections = self::connections($hubs, $access, $egress, $excluded);
            $path = ConnectionScan::earliestArrival($connections, $from->getTimestamp(), self::MIN_TRANSFER_S, self::MAX_LEGS);
            if ($path === null) {
                break;
            }
            // Прямую поездку, которую не отсеял прямой поиск (например, из-за крюка), не выдаём за пересадку.
            $excluded[$path[0]['trip']] = true;
            if (count($path) < 2) {
                continue;
            }
            $journey = $this->verify($path, $a, $b, $aLabel, $bLabel, $seats, $viewerId, $aRadius, $bRadius);
            if ($journey !== null) {
                $journeys[] = $journey;
            }
        }

        return $journeys;
    }

    /**
     * Поездки, проходящие мимо точки: время (M) и доля пути в ближайшей к ней точке маршрута.
     *
     * @return array<string, array{departure: int, m: float, f: float}>
     */
    private function passingNear(Point $p, DateTimeImmutable $from, DateTimeImmutable $to, int $seats, ?string $viewerId, int $radius): array
    {
        $rows = $this->db->fetchAllAssociative(
            "SELECT t.id, extract(epoch FROM t.departure_at)::bigint AS dep,
                    ST_InterpolatePoint(t.route, :p::geometry) AS m,
                    ST_LineLocatePoint(ST_Force2D(t.route), :p::geometry) AS f
               FROM trips t
              WHERE t.status = 'published' AND t.seats_free >= :seats
                AND t.departure_at < :to AND t.arrival_at > :from
                AND (CAST(:viewer AS uuid) IS NULL OR t.driver_id <> CAST(:viewer AS uuid))
                AND ST_DWithin(t.route_g, :p::geography, GREATEST(:radius, :flex + 300))
                AND ST_Distance(t.route_g, :p::geography) <= GREATEST(LEAST(:radius, t.max_detour_s * 6 + 1200), :flex + 300)",
            [
                'p' => $p->wkt(),
                'seats' => $seats,
                'from' => $from->modify('-12 hours')->format(DATE_ATOM),
                'to' => $to->modify('+12 hours')->format(DATE_ATOM),
                'viewer' => $viewerId,
                'radius' => self::RADIUS_M,
                'flex' => $radius,
            ],
        );
        $out = [];
        foreach ($rows as $r) {
            $out[(string) $r['id']] = ['departure' => (int) $r['dep'], 'm' => (float) $r['m'], 'f' => (float) $r['f']];
        }

        return $out;
    }

    /**
     * Города на маршрутах всех подходящих поездок окна, по порядку следования.
     *
     * @return array<string, list<array{place: int, at: int, f: float}>>
     */
    private function hubsInWindow(DateTimeImmutable $from, DateTimeImmutable $to, int $seats, ?string $viewerId): array
    {
        $rows = $this->db->fetchAllAssociative(
            "SELECT h.trip_id, h.place_id, h.fraction,
                    extract(epoch FROM t.departure_at)::bigint + h.offset_s AS at
               FROM trip_hubs h
               JOIN trips t ON t.id = h.trip_id
              WHERE t.status = 'published' AND t.seats_free >= :seats
                AND t.departure_at < :to AND t.arrival_at > :from
                AND (CAST(:viewer AS uuid) IS NULL OR t.driver_id <> CAST(:viewer AS uuid))
              ORDER BY h.trip_id, h.seq",
            [
                'seats' => $seats,
                'from' => $from->modify('-12 hours')->format(DATE_ATOM),
                'to' => $to->modify('+12 hours')->format(DATE_ATOM),
                'viewer' => $viewerId,
            ],
        );
        $out = [];
        foreach ($rows as $r) {
            $out[(string) $r['trip_id']][] = ['place' => (int) $r['place_id'], 'at' => (int) $r['at'], 'f' => (float) $r['fraction']];
        }

        return $out;
    }

    /**
     * @param array<string, list<array{place: int, at: int, f: float}>> $hubs
     * @param array<string, array{departure: int, m: float, f: float}> $access
     * @param array<string, array{departure: int, m: float, f: float}> $egress
     * @param array<string, true> $excluded
     * @return list<Connection>
     */
    public static function connections(array $hubs, array $access, array $egress, array $excluded): array
    {
        $out = [];
        foreach ($hubs as $trip => $list) {
            if (isset($excluded[$trip])) {
                continue;
            }
            $count = count($list);
            for ($k = 0; $k + 1 < $count; $k++) {
                $out[] = new Connection($trip, $list[$k]['place'], $list[$k + 1]['place'], $list[$k]['at'], $list[$k + 1]['at']);
            }
            if (isset($access[$trip])) {
                $atA = $access[$trip]['departure'] + (int) $access[$trip]['m'];
                foreach ($list as $hub) {
                    if ($hub['f'] > $access[$trip]['f'] + 0.001) {
                        $out[] = new Connection($trip, ConnectionScan::SOURCE, $hub['place'], $atA, $hub['at']);
                        break;
                    }
                }
            }
            if (isset($egress[$trip])) {
                $atB = $egress[$trip]['departure'] + (int) $egress[$trip]['m'];
                for ($k = $count - 1; $k >= 0; $k--) {
                    if ($list[$k]['f'] < $egress[$trip]['f'] - 0.001) {
                        $out[] = new Connection($trip, $list[$k]['place'], ConnectionScan::TARGET, $list[$k]['at'], $atB);
                        break;
                    }
                }
            }
        }
        usort($out, static fn (Connection $x, Connection $y): int => [$x->dep, $x->arr] <=> [$y->dep, $y->arr]);

        return $out;
    }

    /**
     * Проверка плеч точным поиском и сборка ответа.
     *
     * @param list<array{trip: string, from: int, to: int, dep: int, arr: int}> $path
     * @return array<string, mixed>|null
     */
    private function verify(array $path, Point $a, Point $b, string $aLabel, string $bLabel, int $seats, ?string $viewerId, int $aRadius, int $bRadius): ?array
    {
        $legs = [];
        $start = $a;
        $startLabel = $aLabel;
        $prevArrival = null;
        foreach ($path as $i => $step) {
            $last = $i === count($path) - 1;
            if ($last) {
                $end = $b;
                $endLabel = $bLabel;
            } else {
                // Точка пересадки — где следующий водитель проезжает ближе всего к городу.
                $transfer = $this->transferPoint($path[$i + 1]['trip'], $step['to']);
                if ($transfer === null) {
                    return null;
                }
                [$end, $endLabel] = $transfer;
            }
            $window = (new DateTimeImmutable())->setTimestamp($step['dep']);
            $match = $this->matcher->search(
                $start, $end, $startLabel, $endLabel,
                $window->modify('-3 hours'), $window->modify('+3 hours'),
                $seats, $viewerId, $step['trip'],
                aRadius: $i === 0 ? $aRadius : TripMatcher::STOP_WALK_RADIUS_M,
                bRadius: $last ? $bRadius : TripMatcher::STOP_WALK_RADIUS_M,
            )[0] ?? null;
            if ($match === null) {
                return null;
            }
            if ($prevArrival !== null) {
                $wait = (new DateTimeImmutable($match['pickup']['at']))->getTimestamp() - $prevArrival;
                if ($wait < self::MIN_TRANSFER_S / 2 || $wait > self::MAX_WAIT_S) {
                    return null;
                }
                $match['wait_s'] = $wait;
            }
            $prevArrival = (new DateTimeImmutable($match['arrive_at']))->getTimestamp();
            $legs[] = $match;
            $start = $end;
            $startLabel = $endLabel;
        }

        return [
            'legs' => $legs,
            'transfers' => count($legs) - 1,
            'depart_at' => $legs[0]['pickup']['at'],
            'arrive_at' => $legs[count($legs) - 1]['arrive_at'],
            'price' => array_sum(array_map(static fn (array $l): int => $l['price']['price'], $legs)),
            'hubs' => array_map(fn (array $s): string => $this->placeName($s['to']), array_slice($path, 0, -1)),
        ];
    }

    /** @return array{0: Point, 1: string}|null */
    private function transferPoint(string $nextTrip, int $placeId): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT ST_Y(x) AS lat, ST_X(x) AS lon, ' . Places::nameSql('p', $this->translator->locale()) . ' AS name
               FROM trips t, places p,
                    LATERAL (SELECT ST_ClosestPoint(ST_Force2D(t.route), p.point::geometry) AS x) c
              WHERE t.id = ? AND p.id = ?',
            [$nextTrip, $placeId],
        );

        return $row === false ? null : [new Point((float) $row['lat'], (float) $row['lon']), $this->translator->t('place.transfer', ['name' => $row['name']])];
    }

    private function placeName(int $placeId): string
    {
        return (string) $this->db->fetchOne('SELECT ' . Places::nameSql('p', $this->translator->locale()) . ' FROM places p WHERE id = ?', [$placeId]);
    }

    /**
     * @param list<array<string, mixed>> $journeys
     * @return list<string>
     */
    public static function tripIds(array $journeys): array
    {
        $ids = [];
        foreach ($journeys as $journey) {
            foreach ($journey['legs'] as $leg) {
                $ids[] = $leg['trip_id'];
            }
        }

        return array_values(array_unique($ids));
    }
}
