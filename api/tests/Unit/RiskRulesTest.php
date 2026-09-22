<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Weather\RiskRules;
use PHPUnit\Framework\TestCase;

final class RiskRulesTest extends TestCase
{
    /** @return array<string, ?float> */
    private static function hour(array $over = []): array
    {
        return $over + ['temperature_2m' => 10.0, 'precipitation' => 0.0, 'rain' => 0.0, 'snowfall' => 0.0, 'weather_code' => 0.0, 'wind_gusts_10m' => 5.0, 'visibility' => 20000.0];
    }

    public function testCalmWeatherHasNoRisks(): void
    {
        self::assertSame([], RiskRules::evaluate(self::hour()));
    }

    public function testFreezingRainIsDangerousIce(): void
    {
        $risks = RiskRules::evaluate(self::hour(['temperature_2m' => -1.0, 'precipitation' => 0.4, 'rain' => 0.4]));
        self::assertSame('ice', $risks[0]['type']);
        self::assertSame(2, $risks[0]['level']);
    }

    public function testWarmRainIsNotIce(): void
    {
        $types = array_column(RiskRules::evaluate(self::hour(['temperature_2m' => 8.0, 'precipitation' => 5.0, 'rain' => 5.0])), 'type');
        self::assertNotContains('ice', $types);
        self::assertContains('rain', $types);
    }

    public function testFogAndWindThresholds(): void
    {
        $risks = RiskRules::evaluate(self::hour(['visibility' => 250.0, 'wind_gusts_10m' => 17.0]));
        $levels = array_column($risks, 'level', 'type');
        self::assertSame(2, $levels['fog']);
        self::assertSame(1, $levels['wind']);
        self::assertSame(4, RiskRules::score($risks), 'опасное — 3 очка, внимание — 1');
    }
}
