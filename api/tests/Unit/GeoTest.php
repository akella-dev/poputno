<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Geo\Point;
use App\Domain\Geo\Polyline;
use App\Domain\Routing\Valhalla;
use PHPUnit\Framework\TestCase;

final class GeoTest extends TestCase
{
    public function testPolylineRoundTripKeepsSixDigits(): void
    {
        $points = [new Point(55.755800, 37.617300), new Point(56.858700, 35.917600), new Point(59.934300, 30.335100)];
        $decoded = Polyline::decode(Polyline::encode($points));

        self::assertCount(3, $decoded);
        foreach ($points as $i => $p) {
            self::assertEqualsWithDelta($p->lat, $decoded[$i]->lat, 1e-6);
            self::assertEqualsWithDelta($p->lon, $decoded[$i]->lon, 1e-6);
        }
    }

    public function testHaversineMoscowToPetersburg(): void
    {
        $km = (new Point(55.7558, 37.6173))->distanceTo(new Point(59.9343, 30.3351)) / 1000;
        self::assertEqualsWithDelta(634, $km, 3, 'по прямой ~634 км');
    }

    public function testTripTimeIsSpreadOverVerticesByLength(): void
    {
        // Манёвр на 100 с по трём вершинам: первый отрезок втрое длиннее второго.
        $shape = [new Point(56.0, 36.0), new Point(56.0, 36.03), new Point(56.0, 36.04)];
        $trip = [
            'legs' => [[
                'shape' => Polyline::encode($shape),
                'maneuvers' => [['begin_shape_index' => 0, 'end_shape_index' => 2, 'time' => 100, 'length' => 2.5]],
                'summary' => ['time' => 100, 'length' => 2.5],
            ]],
            'summary' => ['time' => 100, 'length' => 2.5],
        ];
        $route = Valhalla::parseTrip($trip);

        self::assertEqualsWithDelta([0.0, 75.0, 100.0], $route->times, 0.01);
        self::assertStringStartsWith('SRID=4326;LINESTRINGM(', $route->wktM());
    }

    public function testLegsAreJoinedWithoutDuplicateVertexAndTimeAccumulates(): void
    {
        $leg = static fn (Point $a, Point $b, float $time): array => [
            'shape' => Polyline::encode([$a, $b]),
            'maneuvers' => [['begin_shape_index' => 0, 'end_shape_index' => 1, 'time' => $time, 'length' => 1, 'toll' => true]],
            'summary' => ['time' => $time, 'length' => 1],
        ];
        $a = new Point(56.0, 36.0);
        $b = new Point(56.1, 36.0);
        $c = new Point(56.2, 36.0);
        $route = Valhalla::parseTrip(['legs' => [$leg($a, $b, 60), $leg($b, $c, 40)], 'summary' => ['time' => 100, 'length' => 2]]);

        self::assertCount(3, $route->shape, 'общая вершина участков — одна');
        self::assertEqualsWithDelta([0.0, 60.0, 100.0], $route->times, 0.01);
        self::assertSame(2000.0, $route->tollM, 'платные манёвры суммируются');
        self::assertCount(2, $route->legs);
    }
}
