<?php

declare(strict_types=1);

namespace App\Http;

use App\Infrastructure\RequestContext;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/** Сквозной X-Request-Id: пришедший от nginx или свой, в логах и в ответе. */
final readonly class RequestIdMiddleware implements MiddlewareInterface
{
    public function __construct(private RequestContext $context)
    {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $id = $request->getHeaderLine('X-Request-Id');
        if (!preg_match('/^[A-Za-z0-9._-]{8,64}$/', $id)) {
            $id = bin2hex(random_bytes(8));
        }
        $this->context->requestId = $id;
        // Остальному коду — откуда и куда пришёл запрос: журнал берёт поля отсюда.
        $this->context->ip = ClientIp::from($request);
        $this->context->method = $request->getMethod();
        $this->context->path = $request->getUri()->getPath();

        return $handler->handle($request)->withHeader('X-Request-Id', $id);
    }
}
