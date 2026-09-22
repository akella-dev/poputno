<?php

declare(strict_types=1);

namespace App\Action\Auth;

use App\Domain\Admin\Settings;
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

final readonly class RegisterAction
{
    public function __construct(
        private Users $users,
        private SessionStore $sessions,
        private RateLimiter $limiter,
        private Settings $settings,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->limiter->hit('register:' . (ClientIp::from($request) ?? '-'), 20, 3600);
        // Выключатель регистрации на случай наплыва ботов — из админки, не из кода.
        if (!$this->settings->bool('signup.enabled')) {
            throw new ApiException(403, 'signup_closed', 'error.signup_closed');
        }

        $in = Input::body($request);
        $name = $in->string('name', 2, 60);
        $email = $in->email('email');
        $password = $in->string('password', 8, 200);
        if ($email !== '' && $this->users->emailTaken($email)) {
            $in->fail('email', 'auth.email_taken');
        }
        $in->validate();

        $locale = $request->getAttribute('locale');
        $id = $this->users->create($email, password_hash($password, PASSWORD_ARGON2ID), $name, is_string($locale) ? $locale : 'ru');
        $token = $this->sessions->create($id);

        $this->logger->info('Регистрация', [
            'channel' => 'auth',
            'user_id' => $id,
            'ip' => ClientIp::from($request),
        ]);

        return SessionCookie::set(
            Json::respond($response, ['user' => $this->users->me($id)], 201),
            $request,
            $token,
            $this->sessions->ttl(),
        );
    }
}
