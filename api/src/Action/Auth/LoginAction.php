<?php

declare(strict_types=1);

namespace App\Action\Auth;

use App\Domain\Auth\LoginPolicy;
use App\Domain\Auth\SessionStore;
use App\Domain\Users\Users;
use App\Http\ApiException;
use App\Http\ClientIp;
use App\Http\Input;
use App\Http\Json;
use App\Http\SessionCookie;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Log\LoggerInterface;

final readonly class LoginAction
{
    public function __construct(
        private Users $users,
        private SessionStore $sessions,
        private RateLimiter $limiter,
        private LoginPolicy $policy,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $in = Input::body($request);
        $email = $in->email('email');
        $password = $in->string('password', 1, 200);
        $in->validate();

        $ip = ClientIp::from($request);
        // Считаем только промахи: частые входы с верным паролем — обычная
        // работа, а не перебор, и блокировать их нельзя.
        $account = 'login:' . hash('sha256', $email);
        $address = 'login-ip:' . ($ip ?? '-');
        $window = $this->policy->windowS;
        $this->limiter->ensure($account, $this->policy->accountFails, $window);
        $this->limiter->ensure($address, $this->policy->ipFails, $window);

        $credentials = $this->users->credentials($email);
        // Хэш сверяется и для несуществующего email — время ответа не выдаёт, есть ли аккаунт.
        $hash = $credentials['password_hash'] ?? '$argon2id$v=19$m=65536,t=4,p=1$c29tZXNhbHQ$0000000000000000000000000000000000000000000';
        if (!password_verify($password, $hash) || $credentials === null) {
            $this->limiter->fail($account, $window);
            $this->limiter->fail($address, $window);
            // Неудачные входы — отдельная строка журнала: по ней в админке
            // виден подбор пароля задолго до того, как он удастся.
            $this->logger->warning('Неудачный вход', [
                'channel' => 'auth',
                'email' => $email,
                'ip' => $ip,
                'user_id' => $credentials['id'] ?? null,
            ]);

            throw new ApiException(401, 'invalid_credentials', 'error.invalid_credentials');
        }
        if ($credentials['blocked_at'] !== null) {
            $this->logger->warning('Вход заблокированного аккаунта', [
                'channel' => 'security',
                'user_id' => $credentials['id'],
                'ip' => $ip,
                'reason' => $credentials['blocked_reason'],
            ]);

            throw new ApiException(403, 'blocked', 'error.blocked', [], ['reason' => $credentials['blocked_reason'] ?? '']);
        }
        // Пароль верный — прошлые промахи этого аккаунта не в счёт. Счётчик
        // адреса не трогаем: свой вход не должен обнулять чужой перебор.
        $this->limiter->reset($account);
        if (password_needs_rehash($hash, PASSWORD_ARGON2ID)) {
            $this->users->updatePasswordHash($credentials['id'], password_hash($password, PASSWORD_ARGON2ID));
        }

        $locale = $request->getAttribute('locale');
        if (is_string($locale)) {
            $this->users->rememberLocale($credentials['id'], $locale);
        }
        $token = $this->sessions->create($credentials['id']);

        $this->logger->info('Вход в аккаунт', [
            'channel' => 'auth',
            'user_id' => $credentials['id'],
            'ip' => $ip,
            'role' => $credentials['role'],
            'ua' => mb_substr($request->getHeaderLine('User-Agent'), 0, 200) ?: null,
        ]);

        return SessionCookie::set(
            Json::respond($response, ['user' => $this->users->me($credentials['id'])]),
            $request,
            $token,
            $this->sessions->ttl(),
        );
    }
}
