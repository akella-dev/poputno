<?php

declare(strict_types=1);

namespace App\Action\Live;

use App\Domain\Live\Safety;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class LiveAction
{
    public function __construct(private Safety $safety, private RateLimiter $limiter)
    {
    }

    /** @param array{id: string} $args */
    public function share(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $token = $this->safety->share(self::tripId($args), RequireAuth::userId($request));

        return Json::respond($response, ['token' => $token, 'path' => '/share/' . $token]);
    }

    /** @param array{token: string} $args */
    public function shared(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = preg_match('/^[A-Za-z0-9_-]{16,40}$/', $args['token']) ? $this->safety->shared($args['token']) : null;

        return Json::respond($response, ['share' => $data ?? throw ApiException::notFound('share')]);
    }

    /** @param array{id: string} $args */
    public function sos(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $this->limiter->hit('sos:' . $userId, 5, 600);
        $in = Input::body($request);
        $point = $in->has('point') ? $in->point('point') : null;
        $in->validate();

        return Json::respond($response, ['contacts' => $this->safety->sos(self::tripId($args), $userId, $point)]);
    }

    /** @param array{id: string} $args */
    private static function tripId(array $args): string
    {
        return Input::isUuid($args['id']) ? $args['id'] : throw ApiException::notFound('trip');
    }
}
