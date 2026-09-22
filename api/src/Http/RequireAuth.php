<?php

declare(strict_types=1);

namespace App\Http;

use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

final class RequireAuth implements MiddlewareInterface
{
    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        if (!is_string($request->getAttribute('userId'))) {
            throw ApiException::unauthorized();
        }

        return $handler->handle($request);
    }

    /** Идентификатор вошедшего; вызывать только за RequireAuth. */
    public static function userId(ServerRequestInterface $request): string
    {
        $id = $request->getAttribute('userId');
        if (!is_string($id)) {
            throw ApiException::unauthorized();
        }

        return $id;
    }

    public static function optionalUserId(ServerRequestInterface $request): ?string
    {
        $id = $request->getAttribute('userId');

        return is_string($id) ? $id : null;
    }
}
