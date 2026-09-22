<?php

declare(strict_types=1);

namespace App\Action\Overview;

use App\Domain\Geocoding\Places;
use App\Http\Json;
use App\I18n\Translator;
use App\Infrastructure\Cache;
use Doctrine\DBAL\Connection;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Витрина для главной: живые счётчики и маршруты ближайших поездок (огрублённые
 * до ~1 км) — карта в шапке показывает сеть попуток целиком.
 */
final readonly class OverviewAction
{
    public function __construct(private Connection $db, private Cache $cache, private Translator $translator)
    {
    }

    public function __invoke(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $locale = $this->translator->locale();
        $data = $this->cache->remember('overview:v1:' . $locale, 60, fn (): array => [
            'stats' => $this->db->fetchAssociative(
                "SELECT
                    (SELECT count(*) FROM trips WHERE status = 'published' AND departure_at > now()) AS trips,
                    (SELECT coalesce(sum(seats_free), 0) FROM trips WHERE status = 'published' AND departure_at > now()) AS seats,
                    (SELECT count(*) FROM ride_requests WHERE status = 'open') AS requests,
                    (SELECT count(DISTINCT place_id) FROM trip_hubs h JOIN trips t ON t.id = h.trip_id
                      WHERE t.status = 'published' AND t.departure_at > now()) AS cities,
                    (SELECT count(*) FROM users) AS users",
            ),
            'trips' => array_map(static fn (array $r): array => [
                'id' => $r['id'],
                'from' => $r['origin_label'],
                'to' => $r['dest_label'],
                'departure_at' => (new \DateTimeImmutable((string) $r['departure_at']))->format(DATE_ATOM),
                'price' => (int) $r['price'],
                'seats_free' => (int) $r['seats_free'],
                'polyline' => $r['polyline'],
            ], $this->db->fetchAllAssociative(
                'SELECT id, ' . Places::labelSql('t.origin_label', 't.origin', $locale) . ' AS origin_label,
                        ' . Places::labelSql('t.dest_label', 't.dest', $locale) . " AS dest_label, departure_at, price, seats_free,
                        ST_AsEncodedPolyline(ST_Simplify(ST_Force2D(route), 0.01), 6) AS polyline
                   FROM trips t
                  WHERE status = 'published' AND departure_at > now()
                  ORDER BY departure_at
                  LIMIT 120",
            )),
        ]);

        return Json::respond($response, $data);
    }
}
