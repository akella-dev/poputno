<?php

declare(strict_types=1);

namespace App\Domain\Geo;

/**
 * Encoded polyline (алгоритм Google) с точностью 6 знаков — формат Valhalla и
 * `ST_AsEncodedPolyline(geom, 6)` в PostGIS. Фронт декодирует его же.
 */
final class Polyline
{
    /** @return list<Point> */
    public static function decode(string $encoded, int $precision = 6): array
    {
        $factor = 10 ** $precision;
        $points = [];
        $index = 0;
        $lat = 0;
        $lon = 0;
        $length = strlen($encoded);

        while ($index < $length) {
            foreach ([0, 1] as $axis) {
                $result = 0;
                $shift = 0;
                do {
                    $byte = ord($encoded[$index++]) - 63;
                    $result |= ($byte & 0x1f) << $shift;
                    $shift += 5;
                } while ($byte >= 0x20 && $index < $length);
                $delta = ($result & 1) ? ~($result >> 1) : ($result >> 1);
                if ($axis === 0) {
                    $lat += $delta;
                } else {
                    $lon += $delta;
                }
            }
            $points[] = new Point($lat / $factor, $lon / $factor);
        }

        return $points;
    }

    /** @param list<Point> $points */
    public static function encode(array $points, int $precision = 6): string
    {
        $factor = 10 ** $precision;
        $out = '';
        $prevLat = 0;
        $prevLon = 0;
        foreach ($points as $point) {
            $lat = (int) round($point->lat * $factor);
            $lon = (int) round($point->lon * $factor);
            $out .= self::encodeValue($lat - $prevLat) . self::encodeValue($lon - $prevLon);
            $prevLat = $lat;
            $prevLon = $lon;
        }

        return $out;
    }

    private static function encodeValue(int $value): string
    {
        $value = $value < 0 ? ~($value << 1) : ($value << 1);
        $out = '';
        while ($value >= 0x20) {
            $out .= chr((0x20 | ($value & 0x1f)) + 63);
            $value >>= 5;
        }

        return $out . chr($value + 63);
    }
}
