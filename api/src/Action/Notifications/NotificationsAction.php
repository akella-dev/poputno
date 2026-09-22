<?php

declare(strict_types=1);

namespace App\Action\Notifications;

use App\Domain\Chat\Chat;
use App\Domain\Notifications\Notifier;
use App\Http\Json;
use App\Http\RequireAuth;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class NotificationsAction
{
    public function __construct(private Notifier $notifier, private Chat $chat)
    {
    }

    public function list(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);

        return Json::respond($response, $this->notifier->list($userId) + ['unread_messages' => $this->chat->unread($userId)]);
    }

    public function readAll(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->notifier->markAllRead(RequireAuth::userId($request));

        return Json::noContent($response);
    }
}
