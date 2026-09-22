<?php

declare(strict_types=1);

namespace App\Infrastructure;

use Monolog\Formatter\JsonFormatter;
use Monolog\Handler\HandlerInterface;
use Monolog\Handler\StreamHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\LogRecord;

/**
 * Два получателя одной записи: плоский JSON в stderr (его читает docker и
 * привычные консольные инструменты) и таблица `logs`, по которой ищет админка.
 */
final class Logging
{
    public static function create(string $service, bool $debug, RequestContext $context, ?HandlerInterface $database = null): Logger
    {
        $stderr = new StreamHandler('php://stderr', $debug ? Level::Debug : Level::Info);
        $stderr->setFormatter(new JsonFormatter());

        $logger = new Logger($service);
        $logger->pushHandler($stderr);
        if ($database !== null) {
            $logger->pushHandler($database);
        }
        $logger->pushProcessor(static fn (LogRecord $record): LogRecord => $record->with(
            extra: ['request_id' => $context->requestId, 'service' => $service],
        ));

        return $logger;
    }
}
