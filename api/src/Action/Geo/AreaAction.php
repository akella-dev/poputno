<?php

declare(strict_types=1);

namespace App\Action\Geo;

use App\Http\Json;
use App\Infrastructure\Cache;
use Doctrine\DBAL\Connection;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Где сервис работает: контур импортированных регионов. Карты рисуют по нему
 * границу и притеняют всё снаружи — сразу видно, что мы возим по ЦФО и СЗФО, а
 * не «везде». Контур один на всех и меняется только при импорте OSM, поэтому
 * считается раз в сутки: объединение 29 регионов стоит ~300 мс.
 */
final readonly class AreaAction
{
    /** Упрощение контура: ~2 км — на обзорном масштабе разницы не видно, а вес ответа вдвое меньше. */
    private const float TOLERANCE = 0.02;

    public function __construct(private Connection $db, private Cache $cache)
    {
    }

    public function __invoke(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $area = $this->cache->remember('geo:area:v1', 86400, function (): array {
            $row = $this->db->fetchAssociative(
                'WITH outline AS (
                     SELECT ST_SimplifyPreserveTopology(ST_Union(geom), :tolerance) AS geom, count(*) AS regions
                       FROM regions
                 ),
                 -- Обитаемая часть: острова Арктики в регион входят, но карту
                 -- вписывать надо туда, где ездят люди.
                 core AS (SELECT ST_Extent(point::geometry) AS box FROM places WHERE population >= 10000)
                 SELECT regions, ST_AsGeoJSON(geom, 4) AS geometry,
                        ST_XMin(geom) AS min_lon, ST_YMin(geom) AS min_lat,
                        ST_XMax(geom) AS max_lon, ST_YMax(geom) AS max_lat,
                        ST_XMin(box) AS core_min_lon, ST_YMin(box) AS core_min_lat,
                        ST_XMax(box) AS core_max_lon, ST_YMax(box) AS core_max_lat
                   FROM outline, core WHERE geom IS NOT NULL',
                ['tolerance' => self::TOLERANCE],
            );

            return $row === false ? ['regions' => 0, 'geometry' => null, 'bbox' => null, 'core' => null] : [
                'regions' => (int) $row['regions'],
                'geometry' => json_decode((string) $row['geometry'], true),
                'bbox' => [(float) $row['min_lon'], (float) $row['min_lat'], (float) $row['max_lon'], (float) $row['max_lat']],
                'core' => $row['core_min_lon'] === null ? null
                    : [(float) $row['core_min_lon'], (float) $row['core_min_lat'], (float) $row['core_max_lon'], (float) $row['core_max_lat']],
            ];
        });

        return Json::respond($response, $area);
    }
}
