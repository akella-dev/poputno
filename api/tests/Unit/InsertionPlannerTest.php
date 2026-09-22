<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Geo\Point;
use App\Domain\Matching\InsertionPlanner;
use App\Domain\Matching\Option;
use PHPUnit\Framework\TestCase;

final class InsertionPlannerTest extends TestCase
{
    private static function option(string $key, float $walkS = 0.0, string $mode = 'walk'): Option
    {
        return new Option($key, new Point(56.0, 36.0), $key === 'door' ? 'door' : 'fuel', null, $walkS, $walkS * 1.3, $mode);
    }

    /** @return array{time: float, distance: float} */
    private static function t(float $s): array
    {
        return ['time' => $s, 'distance' => $s * 20];
    }

    /**
     * Матрица 2 + n + m: источники [Pa−, Pb−, посадки…, высадки…], цели [Pa+, Pb+, посадки…, высадки…].
     *
     * @param array<string, array{time: float, distance: float}> $cells «s,t» → ячейка
     * @return list<list<array{time: float, distance: float}|null>>
     */
    private static function matrix(int $size, array $cells): array
    {
        $m = array_fill(0, $size, array_fill(0, $size, null));
        foreach ($cells as $key => $cell) {
            [$s, $t] = array_map('intval', explode(',', $key));
            $m[$s][$t] = $cell;
        }

        return $m;
    }

    public function testDetourIsExtraTimeBetweenAnchors(): void
    {
        // Посадка «от двери» требует съезда: 400 + 500 − 600 = 300 с крюка; высадка — на маршруте.
        $matrix = self::matrix(4, [
            '0,0' => self::t(600), '0,2' => self::t(400), '2,0' => self::t(500),
            '1,1' => self::t(600), '1,3' => self::t(300), '3,1' => self::t(300),
        ]);
        $plan = InsertionPlanner::best([self::option('door')], [self::option('door')], $matrix, 1000.0, 5000.0, false, 0, 900.0);

        self::assertNotNull($plan);
        self::assertSame(300.0, $plan->detourS);
        self::assertSame(1400.0, $plan->pickupAtS, 'посадка = якорь + путь до точки');
        // Высадка сдвигается на крюк посадки: 5000 + 300 + 300.
        self::assertSame(5600.0, $plan->dropoffAtS);
    }

    public function testPrefersStopWithSmallerDetourWhenWalkIsShort(): void
    {
        // Дверь: крюк 20 мин. АЗС у трассы: крюк 1 мин, 6 минут пешком.
        $matrix = self::matrix(5, [
            '0,0' => self::t(600), '0,2' => self::t(1200), '2,0' => self::t(600), '0,3' => self::t(330), '3,0' => self::t(330),
            '1,1' => self::t(600), '1,4' => self::t(300), '4,1' => self::t(300),
        ]);
        $plan = InsertionPlanner::best([self::option('door'), self::option('stop:1', 360)], [self::option('door')], $matrix, 0.0, 9000.0, false, 0, 1800.0);

        self::assertNotNull($plan);
        self::assertSame('stop:1', $plan->pickup->key);
        self::assertSame(60.0, $plan->detourS);
    }

    public function testRidersMakeDriverDetourMoreExpensive(): void
    {
        // Дверь: крюк 10 мин, пешком 0. Остановка: без крюка, 9 мин пешком.
        $matrix = self::matrix(5, [
            '0,0' => self::t(600), '0,2' => self::t(900), '2,0' => self::t(300), '0,3' => self::t(300), '3,0' => self::t(300),
            '1,1' => self::t(600), '1,4' => self::t(300), '4,1' => self::t(300),
        ]);
        $pickups = [self::option('door'), self::option('stop:1', 540)];
        $dropoffs = [self::option('door')];

        // Никто не едет: крюк весит половину — дешевле заехать к двери (300 < 540).
        self::assertSame('door', InsertionPlanner::best($pickups, $dropoffs, $matrix, 0, 9000, false, 0, 1800)?->pickup->key);
        // В машине трое: крюк стоит 600 × 2 = 1200 > 540 — пусть пассажир дойдёт.
        self::assertSame('stop:1', InsertionPlanner::best($pickups, $dropoffs, $matrix, 0, 9000, false, 3, 1800)?->pickup->key);
    }

    public function testRejectsWhenDetourExceedsDriverLimit(): void
    {
        $matrix = self::matrix(4, [
            '0,0' => self::t(600), '0,2' => self::t(900), '2,0' => self::t(900),
            '1,1' => self::t(600), '1,3' => self::t(300), '3,1' => self::t(300),
        ]);

        self::assertNull(InsertionPlanner::best([self::option('door')], [self::option('door')], $matrix, 0, 5000, false, 0, 900));
    }

    public function testPairSearchFindsCombinationWithinLimit(): void
    {
        // Посадка у двери: крюк 800 + 300 − 600 = 500.
        // Высадка у двери: крюк 500, у АЗС: 300 и 200 с пешком.
        // Жадно по очкам берётся высадка у двери (250 < 350), и вместе с посадкой
        // выходит 1000 > 900 — отказ. Перебор пар находит 500 + 300 = 800.
        $matrix = self::matrix(5, [
            '0,0' => self::t(600), '0,2' => self::t(800), '2,0' => self::t(300),
            '1,1' => self::t(600), '1,3' => self::t(800), '3,1' => self::t(300), '1,4' => self::t(600), '4,1' => self::t(300),
        ]);
        $plan = InsertionPlanner::best(
            [self::option('door')],
            [self::option('door'), self::option('stop:2', 200)],
            $matrix,
            0,
            5000,
            false,
            0,
            900,
        );

        self::assertNotNull($plan);
        self::assertSame(800.0, $plan->detourS);
        self::assertSame('stop:2', $plan->dropoff->key);
    }

    public function testOverlappingWindowsUseDirectPickupToDropoffLeg(): void
    {
        // Короткая поездка: крюк = t(Pa−→c) + t(c→d) + t(d→Pb+) − t(Pa−→Pb+) = 200 + 400 + 300 − 800.
        $matrix = self::matrix(4, [
            '0,1' => self::t(800), '0,2' => self::t(200), '2,3' => self::t(400), '3,1' => self::t(300),
        ]);
        $plan = InsertionPlanner::best([self::option('door')], [self::option('door')], $matrix, 100.0, 300.0, true, 0, 900.0);

        self::assertNotNull($plan);
        self::assertSame(100.0, $plan->detourS);
        self::assertSame(300.0, $plan->pickupAtS);
        self::assertSame(700.0, $plan->dropoffAtS);
    }

    public function testTransitAccessAllowedFartherThanWalking(): void
    {
        self::assertTrue(self::option('stop:1', 1200)->tooFar(), 'пешком 20 минут — слишком далеко');
        self::assertFalse(self::option('stop:1', 1200, 'transit')->tooFar(), 'через город на транспорте — можно');
        self::assertTrue(self::option('stop:1', 4000, 'transit')->tooFar());
    }
}
