<?php

declare(strict_types=1);

namespace App\Domain\Weather;

use App\I18n\Message;

/**
 * Правила опасной погоды для водителя. Уровни: 1 — внимание, 2 — опасно.
 * Пороги — из рекомендаций для водителей (гололёд при осадках около нуля,
 * порывы от 15 м/с, видимость меньше километра). Текст риска — ключ перевода:
 * его переводит RouteWeather на языке запроса.
 */
final class RiskRules
{
    /**
     * @param array{temperature_2m: ?float, precipitation: ?float, rain: ?float, snowfall: ?float,
     *              weather_code: ?float, wind_gusts_10m: ?float, visibility: ?float} $h
     * @return list<array{type: string, level: int, message: Message}>
     */
    public static function evaluate(array $h): array
    {
        $risks = [];
        $t = $h['temperature_2m'];
        $precip = $h['precipitation'] ?? 0.0;
        $rain = $h['rain'] ?? 0.0;
        $snow = $h['snowfall'] ?? 0.0;
        $gusts = $h['wind_gusts_10m'] ?? 0.0;
        $visibility = $h['visibility'];
        $code = (int) ($h['weather_code'] ?? 0);

        if ($t !== null && $precip >= 0.1 && $t >= -3.0 && $t <= 2.0) {
            $freezingRain = $rain > 0 && $t <= 0.0;
            $risks[] = [
                'type' => 'ice',
                'level' => $freezingRain || $precip >= 1.0 ? 2 : 1,
                'message' => new Message($freezingRain ? 'weather.freezing_rain' : 'weather.ice'),
            ];
        }
        if ($snow >= 0.5) {
            $risks[] = ['type' => 'snow', 'level' => $snow >= 2.0 ? 2 : 1, 'message' => new Message('weather.snow', ['cm' => round($snow, 1)])];
        }
        if ($rain >= 4.0) {
            $risks[] = ['type' => 'rain', 'level' => $rain >= 10.0 ? 2 : 1, 'message' => new Message('weather.rain', ['mm' => (int) round($rain)])];
        }
        if ($gusts >= 15.0) {
            $risks[] = ['type' => 'wind', 'level' => $gusts >= 20.0 ? 2 : 1, 'message' => new Message('weather.wind', ['ms' => (int) round($gusts)])];
        }
        if ($visibility !== null && $visibility < 1000.0) {
            $risks[] = ['type' => 'fog', 'level' => $visibility < 300.0 ? 2 : 1, 'message' => new Message('weather.fog', ['m' => (int) $visibility])];
        }
        if ($code >= 95) {
            $risks[] = ['type' => 'storm', 'level' => $code >= 96 ? 2 : 1, 'message' => new Message($code >= 96 ? 'weather.hail' : 'weather.storm')];
        }

        return $risks;
    }

    /**
     * Итоговая оценка отрезка: опасное весит втрое больше, чем «внимание».
     *
     * @param list<array{type: string, level: int, message: Message}> $risks
     */
    public static function score(array $risks): int
    {
        return array_sum(array_map(static fn (array $r): int => $r['level'] === 2 ? 3 : 1, $risks));
    }
}
