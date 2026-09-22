<?php

declare(strict_types=1);

namespace App\Infrastructure;

use Predis\ClientInterface;
use Throwable;

/** Кэш ответов внешних API в Redis. Недоступный Redis не мешает работе — просто без кэша. */
final readonly class Cache
{
    public function __construct(private ClientInterface $redis)
    {
    }

    /**
     * @template T
     * @param callable(): T $compute
     * @return T
     */
    public function remember(string $key, int $ttl, callable $compute): mixed
    {
        try {
            $hit = $this->redis->get($key);
            if (is_string($hit)) {
                return unserialize($hit);
            }
        } catch (Throwable) {
            return $compute();
        }

        $value = $compute();
        try {
            $this->redis->setex($key, $ttl, serialize($value));
        } catch (Throwable) {
            // Кэш — оптимизация, не источник истины.
        }

        return $value;
    }
}
