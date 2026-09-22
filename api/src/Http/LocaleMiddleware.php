<?php

declare(strict_types=1);

namespace App\Http;

use App\I18n\Translator;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Язык ответа — из Accept-Language (фронт шлёт язык страницы). Атрибут
 * `locale` ставится, только если язык назван явно: по нему SessionMiddleware
 * запоминает язык пользователя для уведомлений и писем.
 */
final readonly class LocaleMiddleware implements MiddlewareInterface
{
    public function __construct(private Translator $translator)
    {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $locale = Translator::negotiate($request->getHeaderLine('Accept-Language'));
        $this->translator->setLocale($locale ?? Translator::DEFAULT);
        if ($locale !== null) {
            $request = $request->withAttribute('locale', $locale);
        }

        return $handler->handle($request)->withHeader('Content-Language', $this->translator->locale());
    }
}
