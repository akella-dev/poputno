<?php

declare(strict_types=1);

namespace App\Domain\Geocoding;

use App\Domain\Geo\Point;
use App\I18n\Translator;
use App\Infrastructure\Cache;

/**
 * Единый поиск мест: сначала свои населённые пункты (мгновенно, без сети),
 * затем адреса Photon, если запрос похож на адрес или своих совпадений мало.
 */
final readonly class Geocoder
{
    public function __construct(private Places $places, private Photon $photon, private Cache $cache, private Translator $translator)
    {
    }

    /** @return list<array<string, mixed>> */
    public function search(string $query, ?Point $near = null): array
    {
        $query = trim(preg_replace('/\s+/u', ' ', $query) ?? '');
        $local = $this->places->search($query, 6);

        $looksLikeAddress = (bool) preg_match('/\d|,|\b(ул|улица|пр|проспект|ш|шоссе|пер|наб|пл|бульвар|азс|вокзал|метро|тц|street|st|avenue|ave|road|rd|highway)\b/iu', $query);
        if (mb_strlen($query) < 3 || (!$looksLikeAddress && count($local) >= 4)) {
            return $local;
        }

        // Подписи адресов зависят от языка — и кэш тоже.
        $locale = $this->translator->locale();
        $nearKey = $near === null ? '' : sprintf('%.1F,%.1F', $near->lat, $near->lon);
        $remote = $this->cache->remember(
            'geo:q:v2:' . md5(mb_strtolower($query) . '|' . $nearKey . '|' . $locale),
            86400,
            fn (): array => $this->places->inRegions($this->photon->search($query, $near, $locale)),
        );

        // Адреса — первыми, если человек явно ввёл адрес.
        $merged = $looksLikeAddress ? [...$remote, ...$local] : [...$local, ...$remote];
        $seen = [];
        $out = [];
        foreach ($merged as $item) {
            $key = mb_strtolower($item['label'] . '|' . $item['sublabel']);
            if (!isset($seen[$key])) {
                $seen[$key] = true;
                $out[] = $item;
            }
        }

        return array_slice($out, 0, 10);
    }

    /**
     * Подпись для точки, выбранной на карте: адрес Photon или «у д. Никольское».
     *
     * @return array<string, mixed>
     */
    public function reverse(Point $point): array
    {
        $locale = $this->translator->locale();
        $key = sprintf('geo:r:%.4F,%.4F:%s', $point->lat, $point->lon, $locale);

        return $this->cache->remember($key, 86400 * 7, function () use ($point, $locale): array {
            $nearest = $this->places->nearest($point);
            $address = $this->photon->reverse($point, $locale);
            if ($address !== null && $address['point']['lat'] !== 0.0) {
                return ['label' => $address['label'], 'sublabel' => $address['sublabel'] ?: ($nearest['region'] ?? ''), 'point' => $point->jsonSerialize()];
            }
            if ($nearest !== null) {
                $label = $nearest['distance_m'] < 1500 ? $nearest['name'] : $this->translator->t('place.near', ['name' => $nearest['name']]);

                return ['label' => $label, 'sublabel' => (string) $nearest['region'], 'point' => $point->jsonSerialize()];
            }

            return ['label' => sprintf('%.5F, %.5F', $point->lat, $point->lon), 'sublabel' => '', 'point' => $point->jsonSerialize()];
        });
    }
}
