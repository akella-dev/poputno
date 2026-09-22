<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use App\Infrastructure\EventBus;
use App\Infrastructure\Topology;
use Doctrine\DBAL\Connection;
use GuzzleHttp\ClientInterface as HttpClientInterface;
use Predis\ClientInterface as RedisClientInterface;
use Throwable;

/**
 * Состояние стенда для страницы обслуживания: живы ли зависимости, сколько
 * занимает база, не встали ли очереди, когда последний раз отмечались воркер и
 * планировщик.
 *
 * Проверки быстрые и с таймаутом: страница админки не должна висеть из-за
 * упавшего сервиса — «не отвечает» здесь тоже ответ.
 */
final readonly class Ops
{
    /** Фоновые процессы отмечаются в Redis; молчание дольше — повод чинить. */
    public const int HEARTBEAT_STALE_S = 180;

    public function __construct(
        private Connection $db,
        private RedisClientInterface $redis,
        private HttpClientInterface $http,
        private EventBus $events,
        private string $valhallaUrl,
        private string $realtimeUrl,
    ) {
    }

    /** @return list<array{name: string, ok: bool, detail: string}> */
    public function services(): array
    {
        return [
            $this->check('postgres', function (): string {
                $row = $this->db->fetchAssociative(
                    'SELECT pg_size_pretty(pg_database_size(current_database())) AS size,
                            (SELECT count(*) FROM pg_stat_activity) AS conns,
                            current_setting(\'server_version\') AS version',
                ) ?: [];

                return sprintf('%s · %s · соединений: %d', $row['version'] ?? '?', $row['size'] ?? '?', (int) ($row['conns'] ?? 0));
            }),
            $this->check('redis', function (): string {
                $this->redis->ping();
                $info = $this->redis->info();
                $memory = is_array($info['Memory'] ?? null) ? ($info['Memory']['used_memory_human'] ?? null) : null;
                $version = is_array($info['Server'] ?? null) ? ($info['Server']['redis_version'] ?? null) : null;

                return sprintf('%s · память: %s', is_string($version) ? $version : '?', is_string($memory) ? $memory : '?');
            }),
            $this->check('rabbitmq', function (): string {
                $parts = [];
                $channel = $this->events->channel();
                foreach (array_keys(Topology::QUEUES) as $queue) {
                    /** @var array{0: string, 1: int, 2: int}|null $state */
                    $state = $channel->queue_declare($queue, passive: true);
                    $parts[] = sprintf('%s: %d', str_replace('poputno.', '', $queue), $state[1] ?? 0);
                }

                return 'в очередях — ' . implode(', ', $parts);
            }),
            $this->check('valhalla', fn (): string => 'маршрутизатор отвечает: ' . $this->ping($this->valhallaUrl . '/status')),
            $this->check('realtime', fn (): string => 'шлюз отвечает: ' . $this->ping($this->realtimeUrl . '/healthz')),
            $this->heartbeat('worker'),
            $this->heartbeat('scheduler'),
        ];
    }

    /** @return list<array{name: string, rows: int, size: string}> */
    public function tables(): array
    {
        return array_map(static fn (array $r): array => [
            'name' => (string) $r['name'],
            'rows' => (int) $r['rows'],
            'size' => (string) $r['size'],
        ], $this->db->fetchAllAssociative(<<<'SQL'
            SELECT c.relname AS name,
                   greatest(c.reltuples, 0)::bigint AS rows,
                   pg_size_pretty(pg_total_relation_size(c.oid)) AS size
              FROM pg_class c
              JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind = 'r'
             ORDER BY pg_total_relation_size(c.oid) DESC
             LIMIT 12
            SQL));
    }

    /** Отметка живости фонового процесса — её ставят worker и scheduler. */
    public static function beat(RedisClientInterface $redis, string $name): void
    {
        try {
            $redis->setex('hb:' . $name, self::HEARTBEAT_STALE_S * 2, (string) time());
        } catch (Throwable) {
            // Отметка — диагностика, а не работа: молчим.
        }
    }

    /** @return array{name: string, ok: bool, detail: string} */
    private function heartbeat(string $name): array
    {
        try {
            $at = $this->redis->get('hb:' . $name);
        } catch (Throwable $e) {
            return ['name' => $name, 'ok' => false, 'detail' => $e->getMessage()];
        }
        if (!is_string($at)) {
            return ['name' => $name, 'ok' => false, 'detail' => 'отметок нет'];
        }
        $ago = time() - (int) $at;

        return [
            'name' => $name,
            'ok' => $ago < self::HEARTBEAT_STALE_S,
            'detail' => sprintf('последняя отметка %d с назад', $ago),
        ];
    }

    /**
     * @param callable(): string $probe
     * @return array{name: string, ok: bool, detail: string}
     */
    private function check(string $name, callable $probe): array
    {
        try {
            return ['name' => $name, 'ok' => true, 'detail' => $probe()];
        } catch (Throwable $e) {
            return ['name' => $name, 'ok' => false, 'detail' => mb_substr($e->getMessage(), 0, 180)];
        }
    }

    private function ping(string $url): string
    {
        $started = microtime(true);
        $response = $this->http->request('GET', $url, ['timeout' => 2.0, 'http_errors' => true]);

        return sprintf('%d за %d мс', $response->getStatusCode(), (int) round((microtime(true) - $started) * 1000));
    }
}
