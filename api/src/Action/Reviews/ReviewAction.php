<?php

declare(strict_types=1);

namespace App\Action\Reviews;

use App\Domain\Reviews\Reviews;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class ReviewAction
{
    public function __construct(private Reviews $reviews)
    {
    }

    /** @param array{id: string} $args id поездки */
    public function pending(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $tripId = Input::isUuid($args['id']) ? $args['id'] : throw ApiException::notFound('trip');

        return Json::respond($response, ['items' => $this->reviews->pending($tripId, RequireAuth::userId($request))]);
    }

    /** @param array{id: string} $args id поездки */
    public function create(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $tripId = Input::isUuid($args['id']) ? $args['id'] : throw ApiException::notFound('trip');
        $in = Input::body($request);
        $target = $in->uuid('target_id');
        $rating = $in->int('rating', 1, 5);
        $text = $in->optionalString('text', 1000);
        $in->validate();

        $this->reviews->create($tripId, RequireAuth::userId($request), $target, $rating, $text);

        return Json::respond($response, ['items' => $this->reviews->pending($tripId, RequireAuth::userId($request))], 201);
    }
}
