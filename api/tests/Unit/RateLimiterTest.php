<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Http\ApiException;
use App\Infrastructure\RateLimiter;
use PHPUnit\Framework\TestCase;
use Predis\ClientInterface;

final class RateLimiterTest extends TestCase
{
    /** @var array<string, int> */
    private array $values = [];

    /** @var array<string, int> */
    private array $ttls = [];

    public function testCorrectPasswordNeverLocks(): void
    {
        // Жалоба, с которой всё началось: человек просто часто входит, а
        // счётчик считал и удачные входы и через десяток закрывал аккаунт.
        $limiter = $this->limiter();
        for ($i = 0; $i < 50; $i++) {
            $limiter->ensure('login:a', 10, 900);
            $limiter->reset('login:a');
        }

        self::assertArrayNotHasKey('rl:login:a', $this->values);
    }

    public function testLocksAfterFailuresAndSaysHowLongToWait(): void
    {
        $limiter = $this->limiter();
        for ($i = 0; $i < 10; $i++) {
            $limiter->ensure('login:a', 10, 900);
            $limiter->fail('login:a', 900);
        }

        try {
            $limiter->ensure('login:a', 10, 900);
            self::fail('Одиннадцатая попытка после десяти промахов должна быть отклонена');
        } catch (ApiException $e) {
            self::assertSame(429, $e->status);
            self::assertSame(['minutes' => 15], $e->params);
            self::assertSame(['Retry-After' => '900'], $e->headers);
        }
    }

    public function testCorrectPasswordForgivesEarlierMistakes(): void
    {
        $limiter = $this->limiter();
        for ($round = 0; $round < 3; $round++) {
            for ($i = 0; $i < 9; $i++) {
                $limiter->fail('login:a', 900);
            }
            $limiter->ensure('login:a', 10, 900);
            $limiter->reset('login:a');
        }

        $this->expectNotToPerformAssertions();
    }

    public function testHitCountsEveryCall(): void
    {
        $limiter = $this->limiter();
        for ($i = 0; $i < 3; $i++) {
            $limiter->hit('search:ip', 3, 60);
        }

        $this->expectException(ApiException::class);
        $limiter->hit('search:ip', 3, 60);
    }

    public function testCounterThatLostItsTtlGetsOneBack(): void
    {
        // Сбой между INCR и EXPIRE оставил бы счётчик без срока — блок навсегда.
        $this->values['rl:login:a'] = 4;
        $this->limiter()->fail('login:a', 900);

        self::assertSame(900, $this->ttls['rl:login:a']);
    }

    /** Redis в памяти: ровно те команды, что зовёт лимитер. */
    private function limiter(): RateLimiter
    {
        $redis = $this->createStub(ClientInterface::class);
        $redis->method('__call')->willReturnCallback(function (string $method, array $args): mixed {
            $key = is_array($args[0]) ? $args[0][0] : $args[0];

            return match ($method) {
                'get' => isset($this->values[$key]) ? (string) $this->values[$key] : null,
                'incr' => $this->values[$key] = ($this->values[$key] ?? 0) + 1,
                'expire' => $this->ttls[$key] = $args[1],
                'ttl' => isset($this->values[$key]) ? ($this->ttls[$key] ?? -1) : -2,
                'del' => (function () use ($key): int {
                    unset($this->values[$key], $this->ttls[$key]);

                    return 1;
                })(),
            };
        });

        return new RateLimiter($redis);
    }
}
