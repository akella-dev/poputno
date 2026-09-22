<?php

declare(strict_types=1);

namespace App\Action\Users;

use App\Domain\Reviews\Reviews;
use App\Domain\Users\Users;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/** Публичный профиль: карточка человека и последние отзывы о нём. */
final readonly class ProfileAction
{
    public function __construct(private Users $users, private Reviews $reviews)
    {
    }

    /** @param array{id: string} $args */
    public function __invoke(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        if (!Input::isUuid($args['id'])) {
            throw ApiException::notFound('user');
        }
        $profile = $this->users->publicProfile($args['id']) ?? throw ApiException::notFound('user');

        return Json::respond($response, [
            'user' => $profile,
            'reviews' => $this->reviews->about($args['id'], 20),
        ]);
    }
}
