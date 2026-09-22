<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Demand\RequestSearch;
use PHPUnit\Framework\TestCase;

/**
 * Порядок запросов у водителя. Главное свойство: приоритет нельзя купить —
 * его дают крюк, длина общего пути, гибкость и репутация.
 */
final class RequestFitTest extends TestCase
{
    public function testCloserToRouteRanksHigher(): void
    {
        $near = RequestSearch::fit(500.0, 0.5, 4.0, 2400, 4.8);
        $far = RequestSearch::fit(12000.0, 0.5, 4.0, 2400, 4.8);

        self::assertGreaterThan($far, $near);
    }

    public function testFlexibilityBeatsRigidWindow(): void
    {
        // Одинаковые люди и путь, разница только в готовности подождать.
        $flexible = RequestSearch::fit(1000.0, 0.5, 8.0, 8000, 4.5);
        $rigid = RequestSearch::fit(1000.0, 0.5, 1.0, 400, 4.5);

        self::assertGreaterThan($rigid, $flexible);
    }

    public function testLongerSharedWayRanksHigher(): void
    {
        $long = RequestSearch::fit(1000.0, 0.8, 4.0, 2400, null);
        $short = RequestSearch::fit(1000.0, 0.1, 4.0, 2400, null);

        self::assertGreaterThan($short, $long);
    }

    public function testNewcomerIsNotPunished(): void
    {
        // Без отзывов — середина шкалы: хуже отличника, но лучше троечника.
        $newcomer = RequestSearch::fit(1000.0, 0.5, 4.0, 2400, null);
        $best = RequestSearch::fit(1000.0, 0.5, 4.0, 2400, 5.0);
        $weak = RequestSearch::fit(1000.0, 0.5, 4.0, 2400, 2.0);

        self::assertGreaterThan($newcomer, $best);
        self::assertGreaterThan($weak, $newcomer);
    }

    public function testStaysWithinUnitRange(): void
    {
        self::assertSame(1.0, RequestSearch::fit(0.0, 1.0, 24.0, 30000, 5.0));
        self::assertSame(0.0, RequestSearch::fit(100000.0, 0.0, 0.0, 0, 0.0));
    }
}
