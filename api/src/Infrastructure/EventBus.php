<?php

declare(strict_types=1);

namespace App\Infrastructure;

use PhpAmqpLib\Connection\AMQPStreamConnection;
use PhpAmqpLib\Channel\AMQPChannel;
use PhpAmqpLib\Message\AMQPMessage;
use Psr\Log\LoggerInterface;
use Throwable;

/**
 * Доменные события api → worker через RabbitMQ (topic-exchange `poputno.events`).
 * Соединение ленивое: запросы, которые ничего не публикуют, брокер не трогают.
 * Сбой брокера не роняет пользовательский запрос: событие теряется с записью в
 * лог — для учебного стенда это осознанный компромисс вместо outbox-таблицы.
 */
final class EventBus
{
    public const string EXCHANGE = 'poputno.events';

    private ?AMQPStreamConnection $connection = null;
    private ?AMQPChannel $channel = null;

    public function __construct(
        private readonly string $url,
        private readonly LoggerInterface $logger,
        private readonly RequestContext $context,
    ) {
    }

    /** @param array<string, mixed> $payload */
    public function publish(string $type, array $payload): void
    {
        try {
            $message = new AMQPMessage(
                (string) json_encode(['type' => $type, 'payload' => $payload], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                [
                    'content_type' => 'application/json',
                    'delivery_mode' => AMQPMessage::DELIVERY_MODE_PERSISTENT,
                    'correlation_id' => $this->context->requestId,
                ],
            );
            $this->channel()->basic_publish($message, self::EXCHANGE, $type);
        } catch (Throwable $e) {
            $this->logger->error('Событие не опубликовано', ['type' => $type, 'error' => $e->getMessage()]);
        }
    }

    public function channel(): AMQPChannel
    {
        if ($this->channel === null) {
            $parts = parse_url($this->url) ?: [];
            $this->connection = new AMQPStreamConnection(
                $parts['host'] ?? 'rabbitmq',
                $parts['port'] ?? 5672,
                urldecode($parts['user'] ?? 'guest'),
                urldecode($parts['pass'] ?? 'guest'),
                connection_timeout: 3.0,
                read_write_timeout: 30.0,
                heartbeat: 15,
            );
            $this->channel = $this->connection->channel();
            Topology::declare($this->channel);
        }

        return $this->channel;
    }

    public function __destruct()
    {
        try {
            $this->channel?->close();
            $this->connection?->close();
        } catch (Throwable) {
            // Закрываемся на выходе — ошибка здесь уже никому не нужна.
        }
    }
}
