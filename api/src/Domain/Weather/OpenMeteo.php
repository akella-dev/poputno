<?php

declare(strict_types=1);

namespace App\Domain\Weather;

use App\Domain\Geo\Point;
use GuzzleHttp\ClientInterface;
use Throwable;

/**
 * Почасовой прогноз Open-Meteo сразу для многих точек одним запросом.
 * Бесплатно и без ключа для некоммерческого использования; горизонт — 16 дней.
 */
final readonly class OpenMeteo
{
    public const int HORIZON_DAYS = 16;

    private const array VARIABLES = [
        'temperature_2m', 'precipitation', 'rain', 'snowfall', 'weather_code', 'wind_gusts_10m', 'visibility',
    ];

    public function __construct(private ClientInterface $http, private string $baseUrl)
    {
    }

    /**
     * @param list<Point> $points
     * @return list<array<string, array<int, float|null>>>|null по точкам: переменная → [unix-час → значение]; null — сервис недоступен
     */
    public function hourly(array $points): ?array
    {
        try {
            $response = $this->http->request('GET', $this->baseUrl . '/v1/forecast', [
                'query' => [
                    'latitude' => implode(',', array_map(static fn (Point $p): string => sprintf('%.3F', $p->lat), $points)),
                    'longitude' => implode(',', array_map(static fn (Point $p): string => sprintf('%.3F', $p->lon), $points)),
                    'hourly' => implode(',', self::VARIABLES),
                    'wind_speed_unit' => 'ms',
                    'timezone' => 'GMT',
                    'timeformat' => 'unixtime',
                    'forecast_days' => self::HORIZON_DAYS,
                ],
                'timeout' => 8.0,
                'connect_timeout' => 3.0,
            ]);
            $data = json_decode((string) $response->getBody(), true);
        } catch (Throwable) {
            return null;
        }
        if (!is_array($data)) {
            return null;
        }
        // Для одной точки Open-Meteo отвечает объектом, для нескольких — массивом.
        $locations = array_is_list($data) ? $data : [$data];

        $out = [];
        foreach ($locations as $location) {
            $hours = $location['hourly']['time'] ?? [];
            $series = [];
            foreach (self::VARIABLES as $var) {
                $values = $location['hourly'][$var] ?? [];
                $series[$var] = [];
                foreach ($hours as $i => $ts) {
                    $series[$var][(int) $ts] = isset($values[$i]) ? (float) $values[$i] : null;
                }
            }
            $out[] = $series;
        }

        return $out;
    }
}
