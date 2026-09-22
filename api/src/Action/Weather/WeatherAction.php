<?php

declare(strict_types=1);

namespace App\Action\Weather;

use App\Domain\Trips\RoutePreviews;
use App\Domain\Trips\Trips;
use App\Domain\Weather\RouteWeather;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class WeatherAction
{
    /** Подбор времени выезда — в пределах ±3 часов от задуманного. */
    private const int SHIFT_RANGE_S = 3 * 3600;

    public function __construct(private RouteWeather $weather, private Trips $trips, private RoutePreviews $previews)
    {
    }

    /** @param array{id: string} $args */
    public function trip(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $row = Input::isUuid($args['id']) ? $this->trips->find($args['id']) : null;
        if ($row === null) {
            throw ApiException::notFound('trip');
        }
        $samples = $this->trips->samples($row['id'], RouteWeather::STEP_S);

        return Json::respond($response, $this->weather->forecast($samples, new \DateTimeImmutable((string) $row['departure_at'])));
    }

    /** Для формы публикации: погода по черновому маршруту и лучшее время выезда. */
    public function preview(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $in = Input::body($request);
        $previewId = $in->string('preview_id', 24, 24);
        $departure = $in->datetime('departure_at');
        $in->validate();

        $route = $this->previews->get(RequireAuth::userId($request), $previewId)
            ?? throw ApiException::conflict('preview_expired');

        return Json::respond($response, $this->weather->forecast(
            $route->sampleByTime(RouteWeather::STEP_S),
            $departure,
            self::SHIFT_RANGE_S,
        ));
    }
}
