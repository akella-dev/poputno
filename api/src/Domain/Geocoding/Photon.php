<?php

declare(strict_types=1);

namespace App\Domain\Geocoding;

use App\Domain\Geo\Point;
use GuzzleHttp\ClientInterface;
use Throwable;

/**
 * Геокодер Photon (данные OSM) — для точных адресов: улица, дом, АЗС.
 * Публичный инстанс komoot работает по правилу честного использования, поэтому
 * ответы кэшируются (см. Geocoder), а сбой Photon не ломает поиск — остаются
 * свои населённые пункты.
 */
final readonly class Photon
{
    /** Прямоугольник ЦФО+СЗФО: выдача не уходит в другие регионы. */
    private const string BBOX = '19.5,49.5,70,82';

    public function __construct(private ClientInterface $http, private string $baseUrl)
    {
    }

    /**
     * `lang=default` — названия как в OSM (по-русски), `en` — английские, где есть.
     *
     * @return list<array<string, mixed>>
     */
    public function search(string $query, ?Point $near = null, string $locale = 'ru', int $limit = 6): array
    {
        $params = ['q' => $query, 'limit' => $limit, 'lang' => self::lang($locale), 'bbox' => self::BBOX];
        if ($near !== null) {
            $params += ['lat' => $near->lat, 'lon' => $near->lon];
        }

        return $this->features('/api/', $params);
    }

    /** @return array<string, mixed>|null */
    public function reverse(Point $point, string $locale = 'ru'): ?array
    {
        return $this->features('/reverse', ['lat' => $point->lat, 'lon' => $point->lon, 'lang' => self::lang($locale), 'limit' => 1])[0] ?? null;
    }

    private static function lang(string $locale): string
    {
        return $locale === 'en' ? 'en' : 'default';
    }

    /**
     * @param array<string, scalar> $params
     * @return list<array<string, mixed>>
     */
    private function features(string $path, array $params): array
    {
        try {
            $response = $this->http->request('GET', $this->baseUrl . $path, [
                'query' => $params,
                'timeout' => 4.0,
                'connect_timeout' => 2.0,
            ]);
            $data = json_decode((string) $response->getBody(), true);
        } catch (Throwable) {
            return [];
        }

        $out = [];
        foreach ($data['features'] ?? [] as $feature) {
            $p = $feature['properties'] ?? [];
            [$lon, $lat] = $feature['geometry']['coordinates'] ?? [0, 0];
            $street = trim(($p['street'] ?? '') . (isset($p['housenumber']) ? ', ' . $p['housenumber'] : ''));
            $name = $p['name'] ?? null;
            $locality = $p['city'] ?? $p['town'] ?? $p['village'] ?? $p['district'] ?? $p['county'] ?? null;
            $label = $name ?? ($street !== '' ? $street : $locality);
            if ($label === null) {
                continue;
            }
            $sub = array_values(array_filter([
                $name !== null && $street !== '' ? $street : null,
                $locality !== $label ? $locality : null,
                $p['state'] ?? null,
            ]));
            $out[] = [
                'id' => 'osm:' . ($p['osm_type'] ?? '') . ($p['osm_id'] ?? ''),
                'source' => 'address',
                'name' => $label,
                'kind' => (string) ($p['osm_value'] ?? ''),
                'label' => $label,
                'sublabel' => implode(', ', $sub),
                'point' => ['lat' => round((float) $lat, 6), 'lon' => round((float) $lon, 6)],
            ];
        }

        return $out;
    }
}
