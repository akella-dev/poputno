<?php

declare(strict_types=1);

namespace App\Action\Users;

use App\Domain\Users\Avatars;
use App\Domain\Users\Users;
use App\Http\ApiException;
use App\Http\Json;
use App\Http\RequireAuth;
use App\I18n\Message;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Message\UploadedFileInterface;

/** Фото профиля: загрузить (multipart, поле `avatar`) или удалить. */
final readonly class AvatarAction
{
    public function __construct(private Avatars $avatars, private Users $users, private RateLimiter $limiter)
    {
    }

    public function upload(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $this->limiter->hit('avatar:' . $userId, 20, 3600);
        $file = $request->getUploadedFiles()['avatar'] ?? null;
        if (!$file instanceof UploadedFileInterface) {
            throw ApiException::validation(['avatar' => new Message('avatar.missing')]);
        }
        $this->avatars->store($userId, $file);

        return Json::respond($response, ['user' => $this->users->me($userId)]);
    }

    public function remove(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $this->avatars->remove($userId);

        return Json::respond($response, ['user' => $this->users->me($userId)]);
    }
}
