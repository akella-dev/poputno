<?php

declare(strict_types=1);

namespace App\Infrastructure;

use Predis\ClientInterface;
use Psr\Log\LoggerInterface;
use Throwable;

/**
 * Мгновенная доставка в браузер: api публикует в Redis-канал `events`, а
 * realtime-шлюз (Socket.io) раздаёт событие в указанные комнаты
 * (`user:<id>`, `trip:<id>`).
 */
final readonly class Realtime
{
    public const string CHANNEL = 'events';

    public function __construct(private ClientInterface $redis, private LoggerInterface $logger)
    {
    }

    /**
     * @param list<string> $rooms
     * @param array<string, mixed> $payload
     */
    public function emit(array $rooms, string $event, array $payload): void
    {
        try {
            $this->redis->publish(self::CHANNEL, (string) json_encode(
                ['rooms' => $rooms, 'event' => $event, 'payload' => $payload],
                JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR,
            ));
        } catch (Throwable $e) {
            $this->logger->warning('Realtime-событие не отправлено', ['event' => $event, 'error' => $e->getMessage()]);
        }
    }
}
