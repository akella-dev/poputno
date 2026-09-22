<?php

declare(strict_types=1);

namespace App\Action\Trips;

use App\Domain\Bookings\BookingService;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/** Водитель управляет поездкой: отмена, старт (живой трекинг), завершение. */
final readonly class LifecycleAction
{
    public function __construct(private BookingService $service)
    {
    }

    /** @param array{id: string, action: string} $args */
    public function __invoke(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $tripId = Input::isUuid($args['id']) ? $args['id'] : throw ApiException::notFound('trip');
        $driverId = RequireAuth::userId($request);
        match ($args['action']) {
            'cancel' => $this->service->cancelTrip($tripId, $driverId),
            'start' => $this->service->start($tripId, $driverId),
            'finish' => $this->service->finish($tripId, $driverId),
            default => throw ApiException::notFound('action'),
        };

        return Json::respond($response, ['ok' => true]);
    }
}
