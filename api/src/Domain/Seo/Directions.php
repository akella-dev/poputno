<?php

declare(strict_types=1);

namespace App\Domain\Seo;

use App\Domain\Geocoding\Places;
use App\Domain\Users\Avatars;
use App\I18n\Translator;
use Doctrine\DBAL\Connection;

/**
 * Направления «город → город» — посадочные страницы поиска: по запросам вроде
 * «попутка Москва Санкт-Петербург» человек попадает сразу на список поездок, а
 * не на пустую форму. Город берётся из узлов маршрута (`trip_hubs`), поэтому
 * поездка попадает во все направления, мимо которых проезжает.
 */
final readonly class Directions
{
    public function __construct(private Connection $db, private Translator $translator)
    {
    }

    /**
     * Популярные направления: первый и последний город каждой будущей поездки.
     *
     * @return list<array<string, mixed>>
     */
    public function popular(int $limit = 12): array
    {
        $locale = $this->translator->locale();
        $rows = $this->db->fetchAllAssociative(
            'SELECT pf.slug AS from_slug, ' . Places::nameSql('pf', $locale) . ' AS from_name,
                    pt.slug AS to_slug, ' . Places::nameSql('pt', $locale) . " AS to_name,
                    count(*) AS trips, min(t.price) AS price
               FROM trips t
               JOIN LATERAL (SELECT place_id FROM trip_hubs WHERE trip_id = t.id ORDER BY seq LIMIT 1) f ON true
               JOIN LATERAL (SELECT place_id FROM trip_hubs WHERE trip_id = t.id ORDER BY seq DESC LIMIT 1) l ON true
               JOIN places pf ON pf.id = f.place_id
               JOIN places pt ON pt.id = l.place_id
              WHERE t.status = 'published' AND t.departure_at > now()
                AND f.place_id <> l.place_id AND pf.population >= 10000 AND pt.population >= 10000
              -- По номерам колонок: `name` совпало бы с колонкой таблицы, а не с псевдонимом.
              GROUP BY 1, 2, 3, 4
              ORDER BY trips DESC, price
              LIMIT :limit",
            ['limit' => $limit],
        );

        return array_map(static fn (array $r): array => [
            'from' => ['slug' => $r['from_slug'], 'name' => $r['from_name']],
            'to' => ['slug' => $r['to_slug'], 'name' => $r['to_name']],
            'trips' => (int) $r['trips'],
            'price' => (int) $r['price'],
        ], $rows);
    }

    /**
     * Страница направления: города, ближайшие поездки и статистика.
     * `null` — такого направления нет (страница отдаёт 404, а не пустоту).
     *
     * @return array<string, mixed>|null
     */
    public function find(string $fromSlug, string $toSlug): ?array
    {
        $from = $this->place($fromSlug);
        $to = $this->place($toSlug);
        if ($from === null || $to === null || $from['id'] === $to['id']) {
            return null;
        }

        $trips = $this->trips((int) $from['id'], (int) $to['id']);

        return [
            'from' => $this->present($from),
            'to' => $this->present($to),
            'trips' => $trips,
            'stats' => [
                'trips' => count($trips),
                'price' => $trips === [] ? null : min(array_column($trips, 'price')),
                'duration_s' => $trips === [] ? null : (int) round(array_sum(array_column($trips, 'duration_s')) / count($trips)),
                'distance_m' => $trips === [] ? null : (int) round(array_sum(array_column($trips, 'distance_m')) / count($trips)),
            ],
            'related' => $this->related((int) $from['id'], (int) $to['id']),
        ];
    }

    /**
     * Что отдавать поисковику в sitemap: направления с поездками и сами поездки.
     *
     * @return array{directions: list<array<string, string>>, trips: list<array<string, string>>}
     */
    public function sitemap(int $directions = 500, int $trips = 1000): array
    {
        return [
            'directions' => array_map(
                static fn (array $r): array => ['from' => (string) $r['from_slug'], 'to' => (string) $r['to_slug']],
                $this->db->fetchAllAssociative(
                    "SELECT DISTINCT pf.slug AS from_slug, pt.slug AS to_slug
                       FROM trips t
                       JOIN LATERAL (SELECT place_id FROM trip_hubs WHERE trip_id = t.id ORDER BY seq LIMIT 1) f ON true
                       JOIN LATERAL (SELECT place_id FROM trip_hubs WHERE trip_id = t.id ORDER BY seq DESC LIMIT 1) l ON true
                       JOIN places pf ON pf.id = f.place_id
                       JOIN places pt ON pt.id = l.place_id
                      WHERE t.status = 'published' AND t.departure_at > now()
                        AND f.place_id <> l.place_id AND pf.population >= 10000 AND pt.population >= 10000
                      LIMIT :limit",
                    ['limit' => $directions],
                ),
            ),
            'trips' => array_map(
                static fn (array $r): array => ['id' => (string) $r['id'], 'updated_at' => (string) $r['updated_at']],
                $this->db->fetchAllAssociative(
                    "SELECT id, greatest(created_at, now() - interval '1 day') AS updated_at
                       FROM trips
                      WHERE status = 'published' AND departure_at > now()
                      ORDER BY departure_at
                      LIMIT :limit",
                    ['limit' => $trips],
                ),
            ),
        ];
    }

    /** @return array<string, mixed>|null */
    private function place(string $slug): ?array
    {
        $locale = $this->translator->locale();
        $row = $this->db->fetchAssociative(
            'SELECT id, slug, ' . Places::nameSql('p', $locale) . ' AS name, ' . Places::nameSql('p', $locale, 'region') . ' AS region,
                    population, ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lon
               FROM places p
              WHERE slug = :slug AND population >= 10000
              ORDER BY population DESC
              LIMIT 1',
            ['slug' => $slug],
        );

        return $row === false ? null : $row;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function present(array $row): array
    {
        return [
            'slug' => $row['slug'],
            'name' => $row['name'],
            'region' => $row['region'],
            'population' => (int) $row['population'],
            'point' => ['lat' => round((float) $row['lat'], 6), 'lon' => round((float) $row['lon'], 6)],
            'radius_m' => Places::flexRadius('city', (int) $row['population']),
        ];
    }

    /** @return list<array<string, mixed>> */
    private function trips(int $fromId, int $toId): array
    {
        $rows = $this->db->fetchAllAssociative(
            "SELECT t.id, t.departure_at, t.price, t.duration_s, t.distance_m, t.seats_free, t.instant_booking,
                    hf.offset_s AS from_offset, ht.offset_s AS to_offset,
                    u.name AS driver_name, u.avatar_seed, u.avatar_path,
                    (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE target_id = t.driver_id) AS driver_rating,
                    c.brand, c.model
               FROM trip_hubs hf
               JOIN trip_hubs ht ON ht.trip_id = hf.trip_id AND ht.place_id = :to AND ht.seq > hf.seq
               JOIN trips t ON t.id = hf.trip_id
               JOIN users u ON u.id = t.driver_id
               JOIN cars c ON c.id = t.car_id
              WHERE hf.place_id = :from AND t.status = 'published' AND t.seats_free > 0
                AND t.departure_at + make_interval(secs => hf.offset_s) > now()
              ORDER BY t.departure_at
              LIMIT 20",
            ['from' => $fromId, 'to' => $toId],
        );

        return array_map(static function (array $r): array {
            $from = (int) $r['from_offset'];
            $to = (int) $r['to_offset'];
            $share = ((int) $r['duration_s']) > 0 ? ($to - $from) / (int) $r['duration_s'] : 1.0;
            $departure = new \DateTimeImmutable((string) $r['departure_at']);

            return [
                'trip_id' => $r['id'],
                // Время у города — отправление плюс его отметка на маршруте.
                'departure_at' => $departure->modify("+{$from} seconds")->format(DATE_ATOM),
                'arrival_at' => $departure->modify("+{$to} seconds")->format(DATE_ATOM),
                'duration_s' => $to - $from,
                'distance_m' => (int) round(((int) $r['distance_m']) * $share),
                // Оценка: точную цену считает поиск, когда известны точки посадки.
                'price' => (int) (round(((int) $r['price']) * $share / 10) * 10),
                'seats_free' => (int) $r['seats_free'],
                'instant_booking' => (bool) $r['instant_booking'],
                'driver' => [
                    'name' => $r['driver_name'],
                    'avatar_seed' => $r['avatar_seed'],
                    'avatar_url' => Avatars::url($r['avatar_path']),
                    'rating' => $r['driver_rating'] === null ? null : (float) $r['driver_rating'],
                ],
                'car' => ['brand' => $r['brand'], 'model' => $r['model']],
            ];
        }, $rows);
    }

    /**
     * Куда ещё едут из этого города: перелинковка между страницами направлений.
     *
     * @return list<array<string, mixed>>
     */
    private function related(int $fromId, int $excludeToId): array
    {
        $locale = $this->translator->locale();
        // Конечные города поездок, проходящих через этот: соседние посёлки по
        // пути — не «направление», на такую страницу никто не ищет.
        $rows = $this->db->fetchAllAssociative(
            'SELECT pt.slug, ' . Places::nameSql('pt', $locale) . " AS name, count(*) AS trips
               FROM trips t
               JOIN trip_hubs hf ON hf.trip_id = t.id AND hf.place_id = :from
               JOIN LATERAL (
                   SELECT place_id, seq FROM trip_hubs WHERE trip_id = t.id ORDER BY seq DESC LIMIT 1
               ) l ON l.seq > hf.seq
               JOIN places pt ON pt.id = l.place_id
              WHERE l.place_id NOT IN (:exclude, :from)
                AND t.status = 'published' AND t.departure_at > now()
                AND pt.population >= 10000
              GROUP BY 1, 2
              ORDER BY trips DESC
              LIMIT 8",
            ['from' => $fromId, 'exclude' => $excludeToId],
        );

        return array_map(static fn (array $r): array => [
            'slug' => $r['slug'],
            'name' => $r['name'],
            'trips' => (int) $r['trips'],
        ], $rows);
    }
}
