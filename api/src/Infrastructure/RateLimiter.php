<?php

declare(strict_types=1);

namespace App\Infrastructure;

use App\Http\ApiException;
use Predis\ClientInterface;
use Throwable;

/**
 * Фиксированное окно в Redis. Отказ Redis пропускает запрос (fail-open):
 * лимит защищает от перебора, но не должен класть вход целиком.
 *
 * Режимов два. `hit` считает каждое обращение — для дорогих операций (поиск,
 * геокодер, файлы), где частота и есть нагрузка. `ensure` + `fail` + `reset`
 * считают только промахи — для проверки секрета (пароль, код): там опасен
 * подбор, а не частота, и верный секрет обнуляет счётчик. Иначе человек,
 * который просто часто входит, упирается в защиту от перебора.
 */
final readonly class RateLimiter
{
    public function __construct(private ClientInterface $redis)
    {
    }

    public function hit(string $bucket, int $limit, int $windowS): void
    {
        if ($this->increment($bucket, $windowS) > $limit) {
            throw $this->limited($bucket, $windowS);
        }
    }

    /** До проверки секрета: не исчерпаны ли промахи. Сам вызов не считается. */
    public function ensure(string $bucket, int $limit, int $windowS): void
    {
        try {
            $count = (int) $this->redis->get(self::key($bucket));
        } catch (Throwable) {
            return;
        }
        if ($count >= $limit) {
            throw $this->limited($bucket, $windowS);
        }
    }

    /** Неверный секрет: засчитываем промах. */
    public function fail(string $bucket, int $windowS): void
    {
        $this->increment($bucket, $windowS);
    }

    /** Верный секрет: прошлые промахи больше не в счёт. */
    public function reset(string $bucket): void
    {
        try {
            $this->redis->del([self::key($bucket)]);
        } catch (Throwable) {
            return;
        }
    }

    private function increment(string $bucket, int $windowS): int
    {
        $key = self::key($bucket);
        try {
            $count = (int) $this->redis->incr($key);
            // Срок ставим и первому обращению, и счётчику, который его потерял
            // (сбой между INCR и EXPIRE): иначе блок стал бы вечным.
            if ($count === 1 || (int) $this->redis->ttl($key) === -1) {
                $this->redis->expire($key, $windowS);
            }

            return $count;
        } catch (Throwable) {
            return 0;
        }
    }

    /** Отказ со сроком: сколько ждать, видно и в тексте, и в `Retry-After`. */
    private function limited(string $bucket, int $windowS): ApiException
    {
        try {
            $ttl = (int) $this->redis->ttl(self::key($bucket));
        } catch (Throwable) {
            $ttl = -1;
        }
        $wait = $ttl > 0 ? $ttl : $windowS;

        return new ApiException(
            429,
            'rate_limited',
            'error.rate_limited',
            [],
            ['minutes' => (int) ceil($wait / 60)],
            ['Retry-After' => (string) $wait],
        );
    }

    private static function key(string $bucket): string
    {
        return 'rl:' . $bucket;
    }
}
