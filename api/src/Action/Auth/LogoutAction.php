<?php

declare(strict_types=1);

namespace App\Action\Auth;

use App\Domain\Admin\Staff;
use App\Domain\Auth\SessionStore;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Http\SessionCookie;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Log\LoggerInterface;

final readonly class LogoutAction
{
    public function __construct(
        private SessionStore $sessions,
        private Staff $staff,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $token = $request->getAttribute('sessionToken');
        if (is_string($token)) {
            // Замок админки закрывается вместе с сессией, а не по сроку.
            $this->staff->lock($token);
            $this->sessions->destroy($token);
            $this->logger->info('Выход из аккаунта', [
                'channel' => 'auth',
                'user_id' => RequireAuth::optionalUserId($request),
            ]);
        }

        return SessionCookie::clear(Json::noContent($response), $request);
    }
}
