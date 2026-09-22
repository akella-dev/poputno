<?php

declare(strict_types=1);

namespace App\Domain\Geocoding;

use App\Domain\Geo\Point;
use App\I18n\Translator;
use Doctrine\DBAL\Connection;

/**
 * Населённые пункты из OSM в своей базе: автодополнение без внешних сервисов,
 * с опечатками (pg_trgm) и весом «город выше деревни».
 */
final readonly class Places
{
    public function __construct(private Connection $db, private Translator $translator)
    {
    }

    /**
     * Подпись точки поездки на языке запроса (SQL-функция place_label: если
     * подпись — город рядом с точкой, английской версии — его name_en).
     */
    public static function labelSql(string $label, string $point, string $locale): string
    {
        return $locale === 'en' ? "place_label({$label}, {$point}, 'en')" : $label;
    }

    /**
     * Название места на языке запроса — выражение SQL для таблицы с алиасом
     * `$alias`. Английского названия может не быть — тогда исходное.
     */
    public static function nameSql(string $alias, string $locale, string $column = 'name'): string
    {
        return $locale === 'en' ? "coalesce({$alias}.{$column}_en, {$alias}.{$column})" : "{$alias}.{$column}";
    }

    /**
     * Радиус «гибкого» поиска по городу: кто ищет «Тверь», готов доехать до
     * трассы на городском транспорте. Для сёл и деревень — только пешком.
     */
    public static function flexRadius(string $kind, ?int $population): int
    {
        if (!in_array($kind, ['city', 'town'], true)) {
            return 1200;
        }

        return (int) min(15000, 3000 + sqrt(max(0, $population ?? 0)) * 20);
    }

    /** @return list<array<string, mixed>> */
    public function search(string $query, int $limit = 8): array
    {
        $q = mb_strtolower(trim($query));
        if (mb_strlen($q) < 2) {
            return [];
        }
        // Ищем по обоим названиям: в английской версии набирают и «Tver», и «Тверь».
        $locale = $this->translator->locale();
        $rows = $this->db->fetchAllAssociative(
            'SELECT id, ' . self::nameSql('p', $locale) . ' AS name, kind, population, ' . self::nameSql('p', $locale, 'region') . " AS region,
                    ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lon
               FROM places p
              WHERE lower(name) LIKE :prefix OR lower(name) % :q
                 OR lower(name_en) LIKE :prefix OR lower(name_en) % :q
              ORDER BY (lower(name) = :q OR lower(name_en) = :q) DESC,
                       (lower(name) LIKE :prefix OR lower(name_en) LIKE :prefix) DESC,
                       rank DESC,
                       greatest(similarity(lower(name), :q), similarity(lower(coalesce(name_en, '')), :q)) DESC
              LIMIT :limit",
            ['prefix' => addcslashes($q, '%_\\') . '%', 'q' => $q, 'limit' => $limit],
        );

        return array_map($this->present(...), $rows);
    }

    /**
     * Оставляет только то, что лежит в рабочем регионе. Photon знает весь мир и
     * с радостью предложит улицу в Магнитогорске — но маршрут туда мы не
     * построим, а обещать то, чего нет, хуже, чем не найти ничего.
     *
     * @param list<array<string, mixed>> $items
     * @return list<array<string, mixed>>
     */
    public function inRegions(array $items): array
    {
        if ($items === []) {
            return [];
        }

        $points = [];
        foreach ($items as $item) {
            /** @var array{lat: float, lon: float} $point */
            $point = $item['point'];
            $points[] = sprintf('%F %F', $point['lon'], $point['lat']);
        }

        $inside = $this->db->fetchFirstColumn(
            'WITH pts AS (
                 SELECT (d).path[1] AS i, (d).geom AS g
                   FROM (SELECT ST_Dump(ST_GeomFromText(:points, 4326)) AS d) x
             )
             SELECT i FROM pts WHERE EXISTS (SELECT 1 FROM regions r WHERE ST_Intersects(r.geom, pts.g))',
            ['points' => 'MULTIPOINT(' . implode(',', $points) . ')'],
        );

        $keep = array_flip(array_map(intval(...), $inside));

        return array_values(array_filter(
            $items,
            static fn (int $i): bool => isset($keep[$i + 1]),
            ARRAY_FILTER_USE_KEY,
        ));
    }

    /**
     * Ближайший населённый пункт — подпись для точки, у которой нет адреса.
     *
     * @return array<string, mixed>|null
     */
    public function nearest(Point $point, int $radiusM = 15000): ?array
    {
        $locale = $this->translator->locale();
        $row = $this->db->fetchAssociative(
            'SELECT id, ' . self::nameSql('p', $locale) . ' AS name, kind, population, ' . self::nameSql('p', $locale, 'region') . ' AS region,
                    ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lon,
                    ST_Distance(point, :p::geography) AS distance
               FROM places p
              WHERE ST_DWithin(point, :p::geography, :r)
              ORDER BY point <-> :p::geography, rank DESC
              LIMIT 1',
            ['p' => $point->wkt(), 'r' => $radiusM],
        );

        return $row === false ? null : $this->present($row) + ['distance_m' => (int) $row['distance']];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function present(array $row): array
    {
        $kindLabel = $this->translator->t('place.kind.' . $row['kind']);

        return [
            'id' => 'place:' . $row['id'],
            'source' => 'place',
            'name' => $row['name'],
            'kind' => $row['kind'],
            'kind_label' => $kindLabel,
            'region' => $row['region'],
            'population' => $row['population'] === null ? null : (int) $row['population'],
            'label' => $row['name'],
            'sublabel' => trim(($row['region'] ?? '') . (in_array($row['kind'], ['village', 'hamlet'], true) ? ' · ' . $kindLabel : ''), ' ·'),
            'point' => ['lat' => round((float) $row['lat'], 6), 'lon' => round((float) $row['lon'], 6)],
            'radius_m' => self::flexRadius((string) $row['kind'], $row['population'] === null ? null : (int) $row['population']),
        ];
    }
}
