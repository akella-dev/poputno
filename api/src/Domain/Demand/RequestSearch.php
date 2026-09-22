<?php

declare(strict_types=1);

namespace App\Domain\Demand;

use App\Domain\Cars\Cars;
use App\Domain\Geo\Point;
use App\Domain\Pricing\PriceCalculator;
use App\Domain\Routing\RoutingUnavailable;
use App\Domain\Routing\Valhalla;
use App\Domain\Users\Avatars;
use App\Http\ApiException;
use DateTimeImmutable;

/**
 * Обратный поиск: водитель вводит свой маршрут и видит, кого он подобрал бы по
 * дороге. Поездки ещё нет, поэтому маршрут строится «начерно» (как в
 * предпросмотре), а вместо точного крюка берётся отклонение точек пассажира от
 * линии маршрута — этого хватает, чтобы отсортировать и оценить компенсацию.
 *
 * Приоритет в выдаче не продаётся: порядок задаёт `fit` — близость к маршруту,
 * длина общего пути, гибкость пассажира и его репутация.
 */
final readonly class RequestSearch
{
    /** Ширина коридора вокруг маршрута, м. */
    private const int CORRIDOR_M = 20000;

    /** Вклад в `fit`: близость, общий путь, гибкость, репутация. */
    private const array WEIGHTS = ['near' => 0.45, 'share' => 0.20, 'flex' => 0.20, 'trust' => 0.15];

    public function __construct(
        private Valhalla $valhalla,
        private RideRequests $requests,
        private PriceCalculator $pricing,
        private Cars $cars,
    ) {
    }

    /**
     * @param string $sort `fit` — лучше подходит, `time` — раньше по пути, `price` — больше компенсация
     * @return array{route: array<string, mixed>, cost: array<string, mixed>, items: list<array<string, mixed>>}
     */
    public function along(string $driverId, Point $origin, Point $dest, DateTimeImmutable $day, int $seats, string $sort = 'fit'): array
    {
        try {
            $route = $this->valhalla->route([$origin, $dest])[0];
        } catch (RoutingUnavailable) {
            throw ApiException::conflict('route_not_found');
        }

        // Машина водителя определяет расход и потолок места; если её ещё нет —
        // считаем по типовой, как в предпросмотре поездки.
        $car = $this->cars->ofUser($driverId)[0] ?? PriceCalculator::TYPICAL_CAR;
        $seats = min($seats, (int) $car['seats']);
        $cost = $this->pricing->tripCost($route->distanceM, $route->tollM, (string) $car['fuel'], (float) $car['consumption'], $seats);

        $items = [];
        foreach ($this->requests->openAlongRoute($route->wktM(), $day, $day->modify('+1 day'), $seats, $driverId, self::CORRIDOR_M) as $r) {
            $items[] = $this->present($r, $route->distanceM, $cost);
        }

        usort($items, match ($sort) {
            'time' => static fn (array $a, array $b): int => $a['pickup_s'] <=> $b['pickup_s'],
            'price' => static fn (array $a, array $b): int => $b['price'] <=> $a['price'],
            default => static fn (array $a, array $b): int => $b['fit'] <=> $a['fit'],
        });

        return ['route' => $route->summary(), 'cost' => $cost, 'items' => $items];
    }

    /**
     * @param array<string, mixed> $r
     * @param array<string, mixed> $cost
     * @return array<string, mixed>
     */
    private function present(array $r, float $routeDistanceM, array $cost): array
    {
        $originOff = (float) $r['origin_off_m'];
        $destOff = (float) $r['dest_off_m'];
        // Заезд за пассажиром и возврат на трассу — примерно двойное отклонение.
        $detourM = 2 * ($originOff + $destOff);
        $share = max(0.0, min(1.0, (float) $r['b_frac'] - (float) $r['a_frac']));
        $price = PriceCalculator::passengerPrice(
            (int) $cost['seat_cap'],
            $routeDistanceM,
            $share * $routeDistanceM,
            (float) $cost['rub_per_km'],
            $detourM / 1000,
            (int) $r['seats'],
        );

        $windowH = ((new DateTimeImmutable((string) $r['window_end']))->getTimestamp()
            - (new DateTimeImmutable((string) $r['window_start']))->getTimestamp()) / 3600;
        $rating = isset($r['rating']) ? (float) $r['rating'] : null;

        return [
            'id' => $r['id'],
            'passenger' => [
                'id' => $r['passenger_id'],
                'name' => $r['passenger_name'],
                'avatar_seed' => $r['avatar_seed'],
                'avatar_url' => Avatars::url($r['avatar_path'] === null ? null : (string) $r['avatar_path']),
                'rating' => $rating,
                'reviews_count' => (int) $r['reviews_count'],
                'rides' => (int) $r['rides'],
            ],
            'origin' => [
                'label' => $r['origin_label'],
                'point' => ['lat' => (float) $r['olat'], 'lon' => (float) $r['olon']],
                'radius_m' => (int) $r['origin_radius'],
            ],
            'dest' => [
                'label' => $r['dest_label'],
                'point' => ['lat' => (float) $r['dlat'], 'lon' => (float) $r['dlon']],
                'radius_m' => (int) $r['dest_radius'],
            ],
            'window_start' => (new DateTimeImmutable((string) $r['window_start']))->format(DATE_ATOM),
            'window_end' => (new DateTimeImmutable((string) $r['window_end']))->format(DATE_ATOM),
            'window_h' => round($windowH, 1),
            'seats' => (int) $r['seats'],
            'comment' => $r['comment'],
            'pickup_s' => (int) round((float) $r['pickup_s']),
            'dropoff_s' => (int) round((float) $r['dropoff_s']),
            'off_route_m' => (int) round($originOff + $destOff),
            'detour_m' => (int) round($detourM),
            'share' => round($share, 3),
            'price' => $price['price'],
            'fit' => self::fit(
                $originOff + $destOff,
                $share,
                $windowH,
                (int) $r['origin_radius'] + (int) $r['dest_radius'],
                $rating,
            ),
        ];
    }

    /**
     * Насколько запрос подходит водителю, 0..1. Деньги в формулу не входят
     * намеренно: место в машине не продаётся тому, кто больше заплатит, — выше
     * оказывается тот, к кому меньше крюк, кто едет дольше по пути, кто гибок
     * по времени и месту посадки и кому уже доверяли другие водители.
     *
     * @param float $offRouteM отклонение посадки и высадки от маршрута, м
     * @param float $share доля общего пути, 0..1
     * @param float $windowH ширина окна отправления, ч
     * @param int $radiusM суммарный радиус «готов дойти/доехать», м
     * @param float|null $rating рейтинг пассажира; null — новичок
     */
    public static function fit(float $offRouteM, float $share, float $windowH, int $radiusM, ?float $rating): float
    {
        $near = 1 - min(1.0, $offRouteM / self::CORRIDOR_M);
        $flex = min(1.0, $windowH / 8) * 0.6 + min(1.0, $radiusM / 10000) * 0.4;
        // Новичку — середина шкалы: без отзывов он не хуже и не лучше прочих.
        $trust = $rating === null ? 0.6 : $rating / 5;

        return round(
            self::WEIGHTS['near'] * $near
            + self::WEIGHTS['share'] * min(1.0, $share / 0.6)
            + self::WEIGHTS['flex'] * $flex
            + self::WEIGHTS['trust'] * $trust,
            3,
        );
    }
}
