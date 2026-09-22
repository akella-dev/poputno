<?php

declare(strict_types=1);

namespace App\Action\Seo;

use App\Domain\Seo\Directions;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/** Данные посадочных страниц направлений и карты сайта. */
final readonly class DirectionsAction
{
    public function __construct(private Directions $directions)
    {
    }

    public function popular(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $limit = Input::query($request)->int('limit', 1, 50, 12);

        return Json::respond($response, ['items' => $this->directions->popular($limit)]);
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $direction = $this->directions->find($args['from'], $args['to']) ?? throw ApiException::notFound('direction');

        return Json::respond($response, $direction);
    }

    public function sitemap(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, $this->directions->sitemap());
    }
}
