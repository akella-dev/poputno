<?php

declare(strict_types=1);

namespace App\Http;

use App\Domain\Auth\SessionStore;
use App\Domain\Users\Users;
use App\Infrastructure\RequestContext;
use Predis\ClientInterface;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;
use Throwable;

/**
 * Кладёт в запрос атрибут `userId`, если cookie сессии действительна, и
 * запоминает язык страницы, с которой пришёл человек: на нём потом придут
 * уведомления и письма. Заодно отмечает, что человек был онлайн, и сообщает
 * журналу, от чьего имени идёт запрос.
 */
final readonly class SessionMiddleware implements MiddlewareInterface
{
    public const string COOKIE = 'sid';

    /** Отметку «был онлайн» пишем не чаще раза в минуту на человека. */
    private const int SEEN_EVERY_S = 60;

    public function __construct(
        private SessionStore $sessions,
        private Users $users,
        private RequestContext $context,
        private ClientInterface $redis,
    ) {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $token = $request->getCookieParams()[self::COOKIE] ?? '';
        if (is_string($token) && $token !== '') {
            $userId = $this->sessions->resolve($token);
            if ($userId !== null) {
                $request = $request->withAttribute('userId', $userId)->withAttribute('sessionToken', $token);
                $this->context->userId = $userId;
                $locale = $request->getAttribute('locale');
                if (is_string($locale)) {
                    $this->users->rememberLocale($userId, $locale);
                }
                $this->seen($userId);
            }
        }

        return $handler->handle($request);
    }

    /** Один UPDATE в минуту вместо одного на запрос — «кто онлайн» столько и стоит. */
    private function seen(string $userId): void
    {
        try {
            if ($this->redis->set('seen:' . $userId, '1', 'EX', self::SEEN_EVERY_S, 'NX') === null) {
                return;
            }
        } catch (Throwable) {
            return;
        }
        $this->users->touch($userId);
    }
}
