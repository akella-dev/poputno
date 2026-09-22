<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Http\ClientIp;
use PHPUnit\Framework\TestCase;
use Slim\Psr7\Factory\ServerRequestFactory;

final class ClientIpTest extends TestCase
{
    public function testTakesLastForwardedEntry(): void
    {
        // Всё, кроме последнего элемента, клиент может написать сам: адрес
        // посетителя дописывает наш nginx, и он идёт в конце.
        $request = (new ServerRequestFactory())
            ->createServerRequest('GET', '/api/v1/me', ['REMOTE_ADDR' => '172.18.0.5'])
            ->withHeader('X-Forwarded-For', '9.9.9.9, 203.0.113.7');

        self::assertSame('203.0.113.7', ClientIp::from($request));
    }

    public function testFallsBackToRemoteAddress(): void
    {
        $request = (new ServerRequestFactory())
            ->createServerRequest('GET', '/api/v1/me', ['REMOTE_ADDR' => '172.18.0.5']);

        self::assertSame('172.18.0.5', ClientIp::from($request));
    }

    public function testIgnoresGarbage(): void
    {
        $request = (new ServerRequestFactory())
            ->createServerRequest('GET', '/api/v1/me', ['REMOTE_ADDR' => '172.18.0.5'])
            ->withHeader('X-Forwarded-For', 'not-an-address');

        self::assertSame('172.18.0.5', ClientIp::from($request));

        $unknown = (new ServerRequestFactory())->createServerRequest('GET', '/api/v1/me');

        self::assertNull(ClientIp::from($unknown));
    }
}
