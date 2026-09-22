<?php

declare(strict_types=1);

namespace App\Domain\Routing;

use App\Domain\Geo\Point;
use App\Domain\Geo\Polyline;
use GuzzleHttp\ClientInterface;
use GuzzleHttp\Exception\GuzzleException;
use GuzzleHttp\Exception\RequestException;
use GuzzleHttp\Pool;
use GuzzleHttp\Psr7\Request;

/**
 * Клиент Valhalla: маршрут и матрица времён. Валхалла живёт в той же
 * docker-сети, поэтому таймауты короткие — медленный ответ значит сбой.
 */
final readonly class Valhalla
{
    public function __construct(private ClientInterface $http, private string $baseUrl)
    {
    }

    /**
     * @param list<Point> $locations от двух точек: старт, промежуточные, финиш
     * @return list<Route> основной маршрут и альтернативы (если просили)
     */
    public function route(array $locations, string $costing = 'auto', int $alternates = 0): array
    {
        $body = [
            'locations' => array_map(static fn (Point $p): array => ['lat' => $p->lat, 'lon' => $p->lon, 'type' => 'break'], $locations),
            'costing' => $costing,
            'units' => 'kilometers',
            'directions_type' => 'maneuvers',
            'language' => 'ru-RU',
        ];
        if ($alternates > 0 && count($locations) === 2) {
            $body['alternates'] = $alternates;
        }

        $data = $this->post('/route', $body, 20.0);
        $routes = [self::parseTrip($data['trip'] ?? [])];
        foreach ($data['alternates'] ?? [] as $alt) {
            $routes[] = self::parseTrip($alt['trip'] ?? []);
        }

        return $routes;
    }

    /**
     * Матрица «время (с) и расстояние (м)»; null — точка недостижима.
     *
     * @param list<Point> $sources
     * @param list<Point> $targets
     * @return list<list<array{time: float, distance: float}|null>>
     */
    public function matrix(array $sources, array $targets, string $costing = 'auto'): array
    {
        return self::parseMatrix($this->post('/sources_to_targets', self::matrixBody($sources, $targets, $costing), 15.0));
    }

    /**
     * Несколько матриц параллельно — подбор точек посадки для десятка поездок
     * иначе шёл бы последовательно.
     *
     * @param array<array-key, array{sources: list<Point>, targets: list<Point>, costing: string}> $jobs
     * @return array<array-key, list<list<array{time: float, distance: float}|null>>|null> null — матрица не посчиталась
     */
    public function matrices(array $jobs, int $concurrency = 8): array
    {
        $results = array_fill_keys(array_keys($jobs), null);
        $requests = function () use ($jobs): \Generator {
            foreach ($jobs as $key => $job) {
                yield $key => new Request(
                    'POST',
                    $this->baseUrl . '/sources_to_targets',
                    ['Content-Type' => 'application/json'],
                    (string) json_encode(self::matrixBody($job['sources'], $job['targets'], $job['costing'])),
                );
            }
        };

        $pool = new Pool($this->http, $requests(), [
            'concurrency' => $concurrency,
            'options' => ['timeout' => 15.0, 'connect_timeout' => 2.0],
            'fulfilled' => static function ($response, $key) use (&$results): void {
                $data = json_decode((string) $response->getBody(), true);
                $results[$key] = is_array($data) ? self::parseMatrix($data) : null;
            },
            'rejected' => static function (): void {
                // Одна несчитанная матрица выкидывает одного кандидата, а не весь поиск.
            },
        ]);
        $pool->promise()->wait();

        return $results;
    }

    /**
     * @param list<Point> $sources
     * @param list<Point> $targets
     * @return array<string, mixed>
     */
    private static function matrixBody(array $sources, array $targets, string $costing): array
    {
        $map = static fn (Point $p): array => ['lat' => $p->lat, 'lon' => $p->lon];

        return [
            'sources' => array_map($map, $sources),
            'targets' => array_map($map, $targets),
            'costing' => $costing,
            'units' => 'kilometers',
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return list<list<array{time: float, distance: float}|null>>
     */
    private static function parseMatrix(array $data): array
    {
        $rows = [];
        foreach ($data['sources_to_targets'] ?? [] as $row) {
            $rows[] = array_map(
                static fn (array $cell): ?array => isset($cell['time'])
                    ? ['time' => (float) $cell['time'], 'distance' => (float) ($cell['distance'] ?? 0) * 1000]
                    : null,
                $row,
            );
        }

        return $rows;
    }

    /**
     * Склеивает участки поездки в одну линию и раскладывает время манёвров по
     * вершинам пропорционально длине отрезков.
     *
     * @param array<string, mixed> $trip
     */
    public static function parseTrip(array $trip): Route
    {
        $shape = [];
        $times = [];
        $legs = [];
        $tollKm = 0.0;
        $offset = 0.0;

        foreach ($trip['legs'] ?? [] as $legIndex => $leg) {
            $points = Polyline::decode((string) ($leg['shape'] ?? ''));
            $legTimes = array_fill(0, count($points), 0.0);

            foreach ($leg['maneuvers'] ?? [] as $maneuver) {
                $from = (int) $maneuver['begin_shape_index'];
                $to = (int) $maneuver['end_shape_index'];
                $time = (float) ($maneuver['time'] ?? 0);
                if (!empty($maneuver['toll'])) {
                    $tollKm += (float) ($maneuver['length'] ?? 0);
                }
                $lengths = [];
                $total = 0.0;
                for ($i = $from; $i < $to; $i++) {
                    $lengths[$i] = $points[$i]->distanceTo($points[$i + 1]);
                    $total += $lengths[$i];
                }
                for ($i = $from; $i < $to; $i++) {
                    $share = $total > 0 ? $lengths[$i] / $total : 1 / max(1, $to - $from);
                    $legTimes[$i + 1] = $legTimes[$i] + $time * $share;
                }
            }

            // Первая вершина следующего участка совпадает с последней предыдущего.
            foreach ($points as $i => $point) {
                if ($legIndex > 0 && $i === 0) {
                    continue;
                }
                $shape[] = $point;
                $times[] = $offset + $legTimes[$i];
            }
            $legDuration = (float) ($leg['summary']['time'] ?? end($legTimes));
            $legs[] = ['duration' => $legDuration, 'distance' => (float) ($leg['summary']['length'] ?? 0) * 1000];
            $offset += $legDuration;
        }

        if (count($shape) < 2) {
            throw new RoutingUnavailable('Маршрут без геометрии');
        }

        // Время вершин монотонно — PostGIS интерполирует M только на таких линиях.
        for ($i = 1, $n = count($times); $i < $n; $i++) {
            if ($times[$i] < $times[$i - 1]) {
                $times[$i] = $times[$i - 1];
            }
        }

        return new Route(
            shape: $shape,
            times: $times,
            distanceM: (float) ($trip['summary']['length'] ?? 0) * 1000,
            durationS: (float) ($trip['summary']['time'] ?? end($times)),
            tollM: $tollKm * 1000,
            legs: $legs,
        );
    }

    /**
     * @param array<string, mixed> $body
     * @return array<string, mixed>
     */
    private function post(string $path, array $body, float $timeout): array
    {
        try {
            $response = $this->http->request('POST', $this->baseUrl . $path, [
                'json' => $body,
                'timeout' => $timeout,
                'connect_timeout' => 2.0,
            ]);
        } catch (RequestException $e) {
            // 400 от Valhalla — «дорога не найдена» (точка в море, нет связи графа).
            $message = $e->hasResponse()
                ? (string) (json_decode((string) $e->getResponse()?->getBody(), true)['error'] ?? 'маршрут не найден')
                : $e->getMessage();
            throw new RoutingUnavailable($message, 0, $e);
        } catch (GuzzleException $e) {
            throw new RoutingUnavailable($e->getMessage(), 0, $e);
        }

        $data = json_decode((string) $response->getBody(), true);
        if (!is_array($data)) {
            throw new RoutingUnavailable('Некорректный ответ движка маршрутов');
        }

        return $data;
    }
}
