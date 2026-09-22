<?php

declare(strict_types=1);

namespace App\Domain\Trips;

use App\Domain\Cars\Cars;
use App\Domain\Demand\Demand;
use App\Domain\Geo\Point;
use App\Domain\Pricing\PriceCalculator;
use App\Domain\Routing\RoutingUnavailable;
use App\Domain\Routing\Valhalla;
use App\Http\ApiException;
use App\I18n\Message;
use App\Infrastructure\EventBus;
use DateTimeImmutable;

/** Предпросмотр и публикация поездки водителем. */
final readonly class TripPublisher
{
    public function __construct(
        private Valhalla $valhalla,
        private RoutePreviews $previews,
        private PriceCalculator $pricing,
        private Demand $demand,
        private Cars $cars,
        private Trips $trips,
        private EventBus $events,
    ) {
    }

    /**
     * Варианты маршрута с ценой и спросом по пути.
     *
     * @return list<array<string, mixed>>
     */
    public function preview(string $driverId, Point $origin, Point $dest, ?string $carId, int $seats, DateTimeImmutable $departure): array
    {
        $car = $carId !== null ? $this->ownCar($driverId, $carId) : PriceCalculator::TYPICAL_CAR;
        $seats = min($seats, (int) $car['seats']);

        try {
            $routes = $this->valhalla->route([$origin, $dest], alternates: 2);
        } catch (RoutingUnavailable) {
            throw ApiException::conflict('route_not_found');
        }

        $variants = [];
        foreach ($routes as $route) {
            $variants[] = [
                'preview_id' => $this->previews->save($driverId, $route),
                ...$route->summary(),
                'cost' => $this->pricing->tripCost($route->distanceM, $route->tollM, (string) $car['fuel'], (float) $car['consumption'], $seats),
                'demand' => $this->demand->countAlong($route, $departure),
            ];
        }

        return $variants;
    }

    /** @param array<string, mixed> $input проверенный ввод формы */
    public function publish(string $driverId, array $input): string
    {
        $car = $this->ownCar($driverId, $input['car_id']);
        $route = $this->previews->get($driverId, $input['preview_id'])
            ?? throw ApiException::conflict('preview_expired');

        $fields = [];
        if ($input['seats'] > $car['seats']) {
            $fields['seats'] = new Message('trip.seats_max', ['seats' => (int) $car['seats']]);
        }
        $now = new DateTimeImmutable();
        if ($input['departure_at'] < $now->modify('+30 minutes')) {
            $fields['departure_at'] = new Message('trip.departure_soon');
        } elseif ($input['departure_at'] > $now->modify('+60 days')) {
            $fields['departure_at'] = new Message('trip.departure_far');
        }
        $cost = $this->pricing->tripCost($route->distanceM, $route->tollM, $car['fuel'], $car['consumption'], $input['seats']);
        if ($input['price'] > $cost['seat_cap']) {
            $fields['price'] = new Message('trip.price_cap', ['cap' => (int) $cost['seat_cap']]);
        }
        if ($fields !== []) {
            throw ApiException::validation($fields);
        }

        $id = $this->trips->insert([
            'driver_id' => $driverId,
            'car_id' => $car['id'],
            'origin' => $route->shape[0],
            'origin_label' => $input['origin_label'],
            'dest' => $route->shape[array_key_last($route->shape)],
            'dest_label' => $input['dest_label'],
            'departure_at' => $input['departure_at'],
            'seats' => $input['seats'],
            'max_detour_s' => $input['max_detour_min'] * 60,
            'price' => $input['price'],
            'price_cap' => $cost['seat_cap'],
            'cost' => $cost,
            'instant_booking' => $input['instant_booking'],
            'comment' => $input['comment'],
        ], $route);
        $this->trips->rebuildHubs($id);

        $this->events->publish('trip.published', ['trip_id' => $id]);

        return $id;
    }

    /** @return array<string, mixed> */
    private function ownCar(string $driverId, string $carId): array
    {
        $car = $this->cars->find($carId);
        if ($car === null || $car['user_id'] !== $driverId) {
            throw ApiException::validation(['car_id' => new Message('trip.car_required')]);
        }

        return $car;
    }
}
