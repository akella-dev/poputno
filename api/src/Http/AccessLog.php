<?php

declare(strict_types=1);

namespace App\Http;

use App\Infrastructure\RequestContext;
use Monolog\Level;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;
use Psr\Log\LoggerInterface;

/**
 * Одна запись на каждый запрос: метод, путь, код, время ответа, кто и откуда.
 * Уровень зависит от исхода — ошибки клиента это warning, ошибки сервера
 * error: так в журнале можно фильтровать «покажи, что сломалось», не зная
 * заранее, какой путь смотреть.
 *
 * Стоит снаружи обработчика ошибок, чтобы видеть уже готовый ответ, и внутри
 * request-id, чтобы запись склеивалась с остальной цепочкой.
 */
final readonly class AccessLog implements MiddlewareInterface
{
    /** Проверки живости шумят раз в несколько секунд и ничего не рассказывают. */
    private const array SKIP = ['/healthz'];

    public function __construct(private LoggerInterface $logger, private RequestContext $context)
    {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $started = microtime(true);
        $response = $handler->handle($request);

        $path = $request->getUri()->getPath();
        if (in_array($path, self::SKIP, true)) {
            return $response;
        }

        $status = $response->getStatusCode();
        $level = match (true) {
            $status >= 500 => Level::Error,
            $status >= 400 => Level::Warning,
            default => Level::Info,
        };
        $query = $request->getUri()->getQuery();

        $this->logger->log($level, sprintf('%s %s → %d', $request->getMethod(), $path, $status), [
            'channel' => 'http',
            'method' => $request->getMethod(),
            'path' => $path,
            'status' => $status,
            'duration_ms' => (int) round((microtime(true) - $started) * 1000),
            'user_id' => $this->context->userId,
            'ip' => $this->context->ip,
            'query' => $query !== '' ? mb_substr($query, 0, 300) : null,
            'ua' => mb_substr($request->getHeaderLine('User-Agent'), 0, 200) ?: null,
        ]);

        return $response;
    }
}
