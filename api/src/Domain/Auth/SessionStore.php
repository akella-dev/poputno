<?php

declare(strict_types=1);

namespace App\Domain\Auth;

use Predis\ClientInterface;
use Throwable;

/**
 * Серверные сессии в Redis. В cookie — случайный токен, в Redis — только его
 * SHA-256: утечка дампа Redis не даёт готовых cookie. Тот же ключ читает
 * realtime-шлюз, чтобы узнать пользователя сокета.
 *
 * Рядом с сессиями лежит множество токенов одного человека: без него нельзя
 * было бы ни закрыть все входы разом, ни оборвать сессии при блокировке.
 */
final readonly class SessionStore
{
    public function __construct(private ClientInterface $redis, private int $ttl)
    {
    }

    public function create(string $userId): string
    {
        $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $hash = self::hash($token);
        $this->redis->setex('sess:' . $hash, $this->ttl, $userId);
        $this->redis->sadd(self::index($userId), [$hash]);
        $this->redis->expire(self::index($userId), $this->ttl);

        return $token;
    }

    /** Скользящий срок: активная сессия продлевается при каждом обращении. */
    public function resolve(string $token): ?string
    {
        $key = 'sess:' . self::hash($token);
        $userId = $this->redis->get($key);
        if (!is_string($userId)) {
            return null;
        }
        $this->redis->expire($key, $this->ttl);
        $this->redis->expire(self::index($userId), $this->ttl);

        return $userId;
    }

    public function destroy(string $token): void
    {
        $hash = self::hash($token);
        $userId = $this->redis->get('sess:' . $hash);
        $this->redis->del(['sess:' . $hash]);
        if (is_string($userId)) {
            $this->redis->srem(self::index($userId), [$hash]);
        }
    }

    /** Выход со всех устройств: блокировка и смена роли обрывают все входы. */
    public function destroyAll(string $userId): int
    {
        try {
            /** @var list<string> $hashes */
            $hashes = $this->redis->smembers(self::index($userId));
            if ($hashes !== []) {
                $this->redis->del(array_map(static fn (string $h): string => 'sess:' . $h, $hashes));
                // Вместе с сессией закрывается и замок админки.
                $this->redis->del(array_map(static fn (string $h): string => 'adm:' . $h, $hashes));
            }
            $this->redis->del([self::index($userId)]);

            return count($hashes);
        } catch (Throwable) {
            return 0;
        }
    }

    /** Сколько устройств сейчас в сессии — показывает карточка в админке. */
    public function count(string $userId): int
    {
        try {
            /** @var list<string> $hashes */
            $hashes = $this->redis->smembers(self::index($userId));
            $alive = 0;
            foreach ($hashes as $hash) {
                if ($this->redis->exists('sess:' . $hash)) {
                    $alive++;
                }
            }

            return $alive;
        } catch (Throwable) {
            return 0;
        }
    }

    public function ttl(): int
    {
        return $this->ttl;
    }

    private static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    private static function index(string $userId): string
    {
        return 'sess:user:' . $userId;
    }
}
