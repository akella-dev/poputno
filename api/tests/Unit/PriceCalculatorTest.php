<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Pricing\PriceCalculator;
use PHPUnit\Framework\TestCase;

final class PriceCalculatorTest extends TestCase
{
    public function testSeatCapSplitsCostAmongPassengersAndDriver(): void
    {
        // 6000 ₽ на 3 пассажира и водителя = 1500 ₽.
        self::assertSame(1500, PriceCalculator::seatCap(6000.0, 3));
        // Округление вверх до 10 ₽: 1000 / 3 = 333.3 → 340.
        self::assertSame(340, PriceCalculator::seatCap(1000.0, 2));
        // Совсем короткая поездка — не меньше минимального шага.
        self::assertSame(10, PriceCalculator::seatCap(5.0, 3));
    }

    public function testPassengerPaysProportionallyToSegment(): void
    {
        $half = PriceCalculator::passengerPrice(1000, 700_000, 350_000, 9.0, 0.0, 1);
        self::assertSame(0.5, $half['share']);
        self::assertSame(500, $half['price']);

        $full = PriceCalculator::passengerPrice(1000, 700_000, 700_000, 9.0, 0.0, 1);
        self::assertSame(1000, $full['price']);
    }

    public function testDetourIsChargedAtCostToThePassengerItServes(): void
    {
        // 10 лишних км × 9 ₽/км = 90 ₽ сверх доли пути.
        $price = PriceCalculator::passengerPrice(1000, 700_000, 350_000, 9.0, 10.0, 1);
        self::assertSame(90, $price['detour']);
        self::assertSame(590, $price['price']);
    }

    public function testSeveralSeatsShareOneDetour(): void
    {
        // Крюк делается один раз на двоих: по 45 ₽ на место.
        $price = PriceCalculator::passengerPrice(1000, 700_000, 350_000, 9.0, 10.0, 2);
        self::assertSame(1100, $price['price'], '(500 + 45) × 2 с округлением до 10');
    }
}
