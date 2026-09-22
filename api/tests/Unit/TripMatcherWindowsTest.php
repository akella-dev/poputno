<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Matching\TripMatcher;
use PHPUnit\Framework\TestCase;

final class TripMatcherWindowsTest extends TestCase
{
    public function testWindowSpansCandidatesWithMargin(): void
    {
        $w = TripMatcher::windows(['ma' => 5000, 'mb' => 20000, 'duration_s' => 30000, 'waypoints' => []], [4500.0, 6200.0], [19000.0]);

        self::assertSame(4500.0 - TripMatcher::ANCHOR_WINDOW_S, $w['a_minus']);
        self::assertSame(6200.0 + TripMatcher::ANCHOR_WINDOW_S, $w['a_plus']);
        self::assertSame(19000.0 - TripMatcher::ANCHOR_WINDOW_S, $w['b_minus']);
        self::assertFalse($w['overlap']);
    }

    public function testDropoffAtTheVeryEndKeepsWindowOpen(): void
    {
        // Пассажир едет до финиша поездки: его проекция совпадает с концом маршрута.
        $w = TripMatcher::windows(['ma' => 5000, 'mb' => 30000, 'duration_s' => 30000, 'waypoints' => []], [], []);

        self::assertSame(30000.0 - TripMatcher::ANCHOR_WINDOW_S, $w['b_minus'], 'окно высадки не схлопывается в финиш');
        self::assertSame(30000.0, $w['b_plus']);
    }

    public function testWindowDoesNotCrossConfirmedStops(): void
    {
        // Между A и её кандидатами — подтверждённая остановка на 4800 с: окно начинается с неё.
        $w = TripMatcher::windows(['ma' => 5000, 'mb' => 20000, 'duration_s' => 30000, 'waypoints' => [4800, 25000]], [], [24000.0]);

        self::assertSame(4800.0, $w['a_minus']);
        self::assertSame(24000.0 + TripMatcher::ANCHOR_WINDOW_S, $w['b_plus']);

        $tight = TripMatcher::windows(['ma' => 5000, 'mb' => 20000, 'duration_s' => 30000, 'waypoints' => [24500]], [], [24000.0]);
        self::assertSame(24500.0, $tight['b_plus'], 'не заходит за следующую остановку');
    }

    public function testShortRideOverlaps(): void
    {
        $w = TripMatcher::windows(['ma' => 5000, 'mb' => 5600, 'duration_s' => 30000, 'waypoints' => []]);
        self::assertTrue($w['overlap']);
    }

    public function testCombineLeavesCrossCellsEmpty(): void
    {
        $cell = static fn (float $t): array => ['time' => $t, 'distance' => $t * 10];
        // Посадка: [Pa−, c] × [Pa+, c]; высадка: [Pb−, d] × [Pb+, d].
        $pm = [[$cell(600), $cell(400)], [$cell(500), $cell(0)]];
        $dm = [[$cell(700), $cell(300)], [$cell(350), $cell(0)]];
        $m = TripMatcher::combine($pm, $dm, 1, 1);

        self::assertSame(600.0, $m[0][0]['time']);
        self::assertSame(400.0, $m[0][2]['time']);
        self::assertSame(500.0, $m[2][0]['time']);
        self::assertSame(700.0, $m[1][1]['time']);
        self::assertSame(300.0, $m[1][3]['time']);
        self::assertSame(350.0, $m[3][1]['time']);
        self::assertNull($m[2][3], 'посадка → высадка не считается');
        self::assertNull(TripMatcher::combine(null, $dm, 1, 1));
    }
}
