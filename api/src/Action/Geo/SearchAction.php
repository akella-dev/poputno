<?php

declare(strict_types=1);

namespace App\Action\Geo;

use App\Domain\Geocoding\Geocoder;
use App\Http\Input;
use App\Http\Json;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class SearchAction
{
    public function __construct(private Geocoder $geocoder, private RateLimiter $limiter)
    {
    }

    public function search(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->limiter->hit('geo:' . ($request->getServerParams()['REMOTE_ADDR'] ?? '-'), 120, 60);
        $in = Input::query($request);
        $q = $in->string('q', 1, 120);
        $near = $in->has('near') ? $in->point('near') : null;
        $in->validate();

        return Json::respond($response, ['items' => $this->geocoder->search($q, $near)]);
    }

    public function reverse(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->limiter->hit('geo:' . ($request->getServerParams()['REMOTE_ADDR'] ?? '-'), 120, 60);
        $in = Input::query($request);
        $point = $in->point('point');
        $in->validate();

        return Json::respond($response, ['place' => $this->geocoder->reverse($point)]);
    }
}
