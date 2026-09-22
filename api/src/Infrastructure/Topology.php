<?php

declare(strict_types=1);

namespace App\Infrastructure;

use PhpAmqpLib\Channel\AMQPChannel;

/**
 * Очереди RabbitMQ и их привязки — в одном месте. Объявляют и api (при первой
 * публикации), и worker (при старте): объявление идемпотентно, а событие не
 * пропадёт, даже если worker ещё не поднялся — очередь уже будет.
 */
final class Topology
{
    /** Очередь → ключи маршрутизации событий. */
    public const array QUEUES = [
        'poputno.trip-published' => ['trip.published'],
        'poputno.mail' => ['mail.send', 'mail.user'],
    ];

    public static function declare(AMQPChannel $channel): void
    {
        $channel->exchange_declare(EventBus::EXCHANGE, 'topic', durable: true, auto_delete: false);
        foreach (self::QUEUES as $queue => $keys) {
            $channel->queue_declare($queue, durable: true, auto_delete: false);
            foreach ($keys as $key) {
                $channel->queue_bind($queue, EventBus::EXCHANGE, $key);
            }
        }
    }
}
