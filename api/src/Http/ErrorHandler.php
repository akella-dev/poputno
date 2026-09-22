<?php

declare(strict_types=1);

namespace App\Http;

use App\I18n\Message;
use App\I18n\Translator;
use Psr\Http\Message\ResponseFactoryInterface;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Log\LoggerInterface;
use Slim\Exception\HttpException;
use Slim\Exception\HttpMethodNotAllowedException;
use Slim\Exception\HttpNotFoundException;
use Slim\Interfaces\ErrorHandlerInterface;
use Throwable;

/**
 * Любое исключение → контракт ошибок. Непредвиденное пишется в лог целиком,
 * а наружу уходит без подробностей (кроме dev-режима).
 */
final readonly class ErrorHandler implements ErrorHandlerInterface
{
    public function __construct(
        private ResponseFactoryInterface $responses,
        private LoggerInterface $logger,
        private Translator $translator,
        private bool $debug,
    ) {
    }

    public function __invoke(
        ServerRequestInterface $request,
        Throwable $exception,
        bool $displayErrorDetails,
        bool $logErrors,
        bool $logErrorDetails,
    ): ResponseInterface {
        $t = $this->translator;
        [$status, $code, $message, $fields] = match (true) {
            $exception instanceof ApiException => [
                $exception->status,
                $exception->errorCode,
                $t->t($exception->getMessage(), $exception->params),
                array_map(static fn (Message $m): string => $t->message($m), $exception->fields),
            ],
            $exception instanceof HttpNotFoundException => [404, 'not_found', $t->t('error.path_not_found'), []],
            $exception instanceof HttpMethodNotAllowedException => [405, 'method_not_allowed', $t->t('error.method_not_allowed'), []],
            $exception instanceof HttpException => [$exception->getCode(), 'http_error', $exception->getMessage(), []],
            default => [500, 'internal', $t->t('error.internal'), []],
        };

        if ($status >= 500) {
            $this->logger->error($exception->getMessage(), [
                'exception' => $exception::class,
                'file' => $exception->getFile() . ':' . $exception->getLine(),
                'path' => $request->getUri()->getPath(),
            ]);
            if ($this->debug && !$exception instanceof ApiException) {
                $message .= ': ' . $exception->getMessage();
            }
        }

        $body = ['error' => ['code' => $code, 'message' => $message, 'fields' => (object) $fields]];
        $response = Json::respond($this->responses->createResponse(), $body, $status);
        foreach ($exception instanceof ApiException ? $exception->headers : [] as $name => $value) {
            $response = $response->withHeader($name, $value);
        }

        return $response;
    }
}
