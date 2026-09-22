<?php

declare(strict_types=1);

namespace App\Domain\Trips;

use App\Domain\Geo\Polyline;
use App\Domain\Routing\Route;
use Predis\ClientInterface;

/**
 * Черновые маршруты между предпросмотром и публикацией. Водитель выбирает один
 * из вариантов, и публикуется ровно он — без повторного запроса к Valhalla,
 * который мог бы вернуть другую альтернативу.
 */
final readonly class RoutePreviews
{
    private const int TTL = 3600;

    public function __construct(private ClientInterface $redis)
    {
    }

    public function save(string $userId, Route $route): string
    {
        $id = bin2hex(random_bytes(12));
        $this->redis->setex('preview:' . $id, self::TTL, (string) json_encode([
            'user' => $userId,
            'polyline' => $route->polyline(),
            'times' => array_map(static fn (float $t): float => round($t, 1), $route->times),
            'distance' => $route->distanceM,
            'duration' => $route->durationS,
            'toll' => $route->tollM,
            'legs' => $route->legs,
        ]));

        return $id;
    }

    public function get(string $userId, string $id): ?Route
    {
        if (!preg_match('/^[0-9a-f]{24}$/', $id)) {
            return null;
        }
        $raw = $this->redis->get('preview:' . $id);
        $data = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($data) || $data['user'] !== $userId) {
            return null;
        }

        return new Route(
            shape: Polyline::decode($data['polyline']),
            times: array_map('floatval', $data['times']),
            distanceM: (float) $data['distance'],
            durationS: (float) $data['duration'],
            tollM: (float) $data['toll'],
            legs: $data['legs'],
        );
    }
}
