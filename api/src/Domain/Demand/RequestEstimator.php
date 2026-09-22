<?php

declare(strict_types=1);

namespace App\Domain\Demand;

use App\Domain\Geo\Point;
use App\Domain\Pricing\PriceCalculator;
use App\Domain\Routing\RoutingUnavailable;
use App\Domain\Routing\Valhalla;

/**
 * Ориентир цены для запроса попутчика. Машины водителя ещё нет, поэтому
 * считаем по типовой: расход, платные километры и тот же потолок места, что и
 * у поездки. Пассажир цену не назначает — он видит, во сколько дорога обойдётся
 * водителю и какую долю расходов покроет его место.
 */
final readonly class RequestEstimator
{
    public function __construct(private Valhalla $valhalla, private PriceCalculator $pricing)
    {
    }

    /**
     * null — Valhalla недоступна: запрос всё равно нужно уметь создать, просто
     * без ориентира.
     *
     * @return array{distance_m: int, duration_s: int, price: int, price_min: int, price_max: int, polyline: string}|null
     */
    public function estimate(Point $a, Point $b): ?array
    {
        try {
            $route = $this->valhalla->route([$a, $b])[0];
        } catch (RoutingUnavailable) {
            return null;
        }

        $car = PriceCalculator::TYPICAL_CAR;
        $cost = $this->pricing->tripCost($route->distanceM, $route->tollM, $car['fuel'], $car['consumption'], $car['seats']);
        $cap = $cost['seat_cap'];
        $step = PriceCalculator::ROUND_TO;

        return [
            'distance_m' => (int) round($route->distanceM),
            'duration_s' => (int) round($route->durationS),
            'price' => max($step, (int) (round($cap * 0.9 / $step) * $step)),
            'price_min' => max($step, (int) (round($cap * PriceCalculator::USUAL_SHARE / $step) * $step)),
            'price_max' => $cap,
            // Линия нужна карте в форме запроса: пассажир видит свой путь так же,
            // как водитель — свой.
            'polyline' => $route->polyline(),
        ];
    }
}
