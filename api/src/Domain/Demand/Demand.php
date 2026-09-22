<?php

declare(strict_types=1);

namespace App\Domain\Demand;

use App\Domain\Routing\Route;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;

/** Спрос пассажиров: открытые запросы попуток. */
final readonly class Demand
{
    /** Запрос «лежит по пути», если обе его точки не дальше этого от маршрута. */
    public const int ALONG_RADIUS_M = 5000;

    public function __construct(private Connection $db)
    {
    }

    /**
     * Сколько открытых запросов лежит по черновому маршруту в нужном направлении
     * и во время поездки — водитель видит это ещё до публикации.
     */
    public function countAlong(Route $route, DateTimeImmutable $departure): int
    {
        return (int) $this->db->fetchOne(
            'WITH r AS (SELECT ST_Force2D(ST_Simplify(ST_GeomFromEWKT(:route), 0.0005)) AS g)
             SELECT count(*)
               FROM ride_requests q, r
              WHERE q.status = \'open\'
                AND q.window_end >= :from AND q.window_start <= :to
                AND ST_DWithin(q.origin, r.g::geography, :radius)
                AND ST_DWithin(q.dest, r.g::geography, :radius)
                AND ST_LineLocatePoint(r.g, q.origin::geometry) < ST_LineLocatePoint(r.g, q.dest::geometry)',
            [
                'route' => $route->wktM(),
                'from' => $departure->format(DATE_ATOM),
                'to' => $departure->modify('+' . (int) $route->durationS . ' seconds')->format(DATE_ATOM),
                'radius' => self::ALONG_RADIUS_M,
            ],
        );
    }
}
