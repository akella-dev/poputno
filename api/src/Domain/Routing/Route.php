<?php

declare(strict_types=1);

namespace App\Domain\Routing;

use App\Domain\Geo\Point;
use App\Domain\Geo\Polyline;

/**
 * Маршрут с временем проезда каждой вершины. `times[i]` — секунды от старта до
 * вершины `shape[i]`; в базе это M-координата LineStringM.
 */
final readonly class Route
{
    /**
     * @param list<Point> $shape
     * @param list<float> $times
     * @param list<array{duration: float, distance: float}> $legs участки между точками маршрута
     */
    public function __construct(
        public array $shape,
        public array $times,
        public float $distanceM,
        public float $durationS,
        public float $tollM,
        public array $legs,
    ) {
    }

    /** WKT LineStringM для PostGIS: «долгота широта секунды». */
    public function wktM(): string
    {
        $coords = [];
        foreach ($this->shape as $i => $p) {
            $coords[] = sprintf('%.6F %.6F %.1F', $p->lon, $p->lat, $this->times[$i]);
        }

        return 'SRID=4326;LINESTRINGM(' . implode(',', $coords) . ')';
    }

    public function polyline(): string
    {
        return Polyline::encode($this->shape);
    }

    /**
     * Точки через каждые `$stepS` секунд пути (для погоды по маршруту), всегда
     * с первой и последней.
     *
     * @return list<array{point: Point, offset: float}>
     */
    public function sampleByTime(float $stepS): array
    {
        $samples = [['point' => $this->shape[0], 'offset' => 0.0]];
        $next = $stepS;
        $count = count($this->shape);
        for ($i = 1; $i < $count; $i++) {
            if ($this->times[$i] >= $next) {
                $samples[] = ['point' => $this->shape[$i], 'offset' => $this->times[$i]];
                $next = $this->times[$i] + $stepS;
            }
        }
        $last = $count - 1;
        if ($samples[array_key_last($samples)]['offset'] < $this->times[$last] - $stepS / 3) {
            $samples[] = ['point' => $this->shape[$last], 'offset' => $this->times[$last]];
        }

        return $samples;
    }

    /** @return array<string, mixed> */
    public function summary(): array
    {
        return [
            'distance_m' => (int) round($this->distanceM),
            'duration_s' => (int) round($this->durationS),
            'toll_m' => (int) round($this->tollM),
            'polyline' => $this->polyline(),
        ];
    }
}
