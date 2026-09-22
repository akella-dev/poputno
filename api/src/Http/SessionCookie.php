<?php

declare(strict_types=1);

namespace App\Http;

use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class SessionCookie
{
    public static function set(ResponseInterface $response, ServerRequestInterface $request, string $token, int $ttl): ResponseInterface
    {
        return $response->withAddedHeader('Set-Cookie', self::build($request, $token, $ttl));
    }

    public static function clear(ResponseInterface $response, ServerRequestInterface $request): ResponseInterface
    {
        return $response->withAddedHeader('Set-Cookie', self::build($request, '', 0));
    }

    private static function build(ServerRequestInterface $request, string $value, int $ttl): string
    {
        $secure = $request->getUri()->getScheme() === 'https'
            || $request->getHeaderLine('X-Forwarded-Proto') === 'https';

        return sprintf(
            '%s=%s; Path=/; Max-Age=%d; HttpOnly; SameSite=Lax%s',
            SessionMiddleware::COOKIE,
            $value,
            $ttl,
            $secure ? '; Secure' : '',
        );
    }
}
