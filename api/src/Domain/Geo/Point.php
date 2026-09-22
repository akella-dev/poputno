<?php

declare(strict_types=1);

namespace App\Domain\Geo;

use JsonSerializable;

/** Точка WGS84. Порядок в конструкторе — как говорят люди: широта, долгота. */
final readonly class Point implements JsonSerializable
{
    private const float EARTH_RADIUS_M = 6_371_000.0;

    public function __construct(public float $lat, public float $lon)
    {
    }

    /** WKT для PostGIS: там порядок обратный — долгота, широта. */
    public function wkt(): string
    {
        return sprintf('SRID=4326;POINT(%.7F %.7F)', $this->lon, $this->lat);
    }

    /** Расстояние по большому кругу, метры. */
    public function distanceTo(self $other): float
    {
        $dLat = deg2rad($other->lat - $this->lat);
        $dLon = deg2rad($other->lon - $this->lon);
        $a = sin($dLat / 2) ** 2
            + cos(deg2rad($this->lat)) * cos(deg2rad($other->lat)) * sin($dLon / 2) ** 2;

        return 2 * self::EARTH_RADIUS_M * asin(min(1.0, sqrt($a)));
    }

    /** @return array{lat: float, lon: float} */
    public function jsonSerialize(): array
    {
        return ['lat' => round($this->lat, 6), 'lon' => round($this->lon, 6)];
    }

    /** @param array{lat: float|string, lon: float|string} $data */
    public static function fromArray(array $data): self
    {
        return new self((float) $data['lat'], (float) $data['lon']);
    }
}
