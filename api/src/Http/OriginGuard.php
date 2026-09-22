<?php

declare(strict_types=1);

namespace App\Http;

use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Защита от CSRF поверх SameSite=Lax: браузер присылает Origin на каждом
 * изменяющем запросе, и он обязан совпасть с адресом сайта. Запросы без Origin
 * приходят не из браузера (серверные компоненты Next внутри docker-сети) —
 * cookie чужого пользователя у них быть не может.
 */
final readonly class OriginGuard implements MiddlewareInterface
{
    public function __construct(private string $appUrl)
    {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $method = $request->getMethod();
        $origin = $request->getHeaderLine('Origin');

        if (!in_array($method, ['GET', 'HEAD', 'OPTIONS'], true) && $origin !== '' && $origin !== $this->appUrl) {
            throw ApiException::forbidden('error.foreign_origin');
        }

        return $handler->handle($request);
    }
}
