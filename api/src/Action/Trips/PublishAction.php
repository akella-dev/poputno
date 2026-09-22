<?php

declare(strict_types=1);

namespace App\Action\Trips;

use App\Domain\Trips\TripPublisher;
use App\Domain\Trips\Trips;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class PublishAction
{
    public function __construct(private TripPublisher $publisher, private Trips $trips, private RateLimiter $limiter)
    {
    }

    public function preview(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $this->limiter->hit('preview:' . $userId, 60, 600);

        $in = Input::body($request);
        $origin = $in->point('origin');
        $dest = $in->point('dest');
        $carId = $in->has('car_id') ? $in->uuid('car_id') : null;
        $seats = $in->int('seats', 1, 8, 3);
        $departure = $in->has('departure_at') ? $in->datetime('departure_at') : new \DateTimeImmutable('+1 day');
        $in->validate();

        return Json::respond($response, [
            'routes' => $this->publisher->preview($userId, $origin, $dest, $carId, $seats, $departure),
        ]);
    }

    public function publish(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $in = Input::body($request);
        $data = [
            'preview_id' => $in->string('preview_id', 24, 24),
            'car_id' => $in->uuid('car_id'),
            'origin_label' => $in->string('origin_label', 2, 160),
            'dest_label' => $in->string('dest_label', 2, 160),
            'departure_at' => $in->datetime('departure_at'),
            'seats' => $in->int('seats', 1, 8),
            'price' => $in->int('price', 10, 100000),
            'max_detour_min' => $in->int('max_detour_min', 0, 60, 15),
            'instant_booking' => $in->bool('instant_booking'),
            'comment' => $in->optionalString('comment', 1000),
        ];
        $in->validate();

        $id = $this->publisher->publish($userId, $data);

        return Json::respond($response, ['trip' => Trips::present($this->trips->find($id) ?? [])], 201);
    }
}
