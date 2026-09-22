<?php

declare(strict_types=1);

namespace App\Http;

use Psr\Http\Message\ServerRequestInterface;

/**
 * Адрес посетителя за обратным прокси. Берём последний элемент
 * X-Forwarded-For: его дописал наш nginx, всё, что левее, клиент может
 * подделать сам. Без заголовка — REMOTE_ADDR.
 */
final class ClientIp
{
    public static function from(ServerRequestInterface $request): ?string
    {
        $chain = $request->getHeaderLine('X-Forwarded-For');
        if ($chain !== '') {
            $parts = explode(',', $chain);
            $last = trim((string) end($parts));
            if (filter_var($last, FILTER_VALIDATE_IP) !== false) {
                return $last;
            }
        }
        $remote = $request->getServerParams()['REMOTE_ADDR'] ?? null;

        return is_string($remote) && filter_var($remote, FILTER_VALIDATE_IP) !== false ? $remote : null;
    }
}
