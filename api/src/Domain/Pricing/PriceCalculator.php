<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

/**
 * Честная цена: попутка — разделение расходов, а не заработок.
 *
 *   стоимость поездки = км × расход/100 × цена топлива + платные км × тариф
 *   потолок места     = стоимость / (мест + 1)   — водитель платит за себя сам
 *   цена пассажира    = цена места × доля пути + стоимость крюка ради него
 */
final readonly class PriceCalculator
{
    /** Средний тариф платных трасс (М-11, М-12, М-4) для легковой машины, ₽/км. */
    public const float TOLL_RUB_PER_KM = 4.5;

    /** Шаг округления цен, ₽. */
    public const int ROUND_TO = 10;

    /**
     * Типовая машина: по ней считается ориентир, когда машины ещё нет —
     * предпросмотр до выбора машины и оценка запроса попутчика.
     *
     * @var array{fuel: string, consumption: float, seats: int}
     */
    public const array TYPICAL_CAR = ['fuel' => 'ai95', 'consumption' => 8.0, 'seats' => 3];

    /** Водители редко просят потолок: обычная цена — от 70 % до 100 % от него. */
    public const float USUAL_SHARE = 0.7;

    public function __construct(private FuelPrices $fuelPrices)
    {
    }

    /**
     * @return array{fuel: string, consumption: float, fuel_used: float, fuel_price: float, fuel_rub: int,
     *               toll_km: float, toll_rub: int, total_rub: int, seats: int, seat_cap: int, rub_per_km: float}
     */
    public function tripCost(float $distanceM, float $tollM, string $fuel, float $consumption, int $seats): array
    {
        $km = $distanceM / 1000;
        $fuelUsed = $km * $consumption / 100;
        $fuelPrice = $this->fuelPrices->of($fuel);
        $fuelRub = $fuelUsed * $fuelPrice;
        $tollKm = $tollM / 1000;
        $tollRub = $tollKm * self::TOLL_RUB_PER_KM;
        $total = $fuelRub + $tollRub;

        return [
            'fuel' => $fuel,
            'consumption' => $consumption,
            'fuel_used' => round($fuelUsed, 1),
            'fuel_price' => $fuelPrice,
            'fuel_rub' => (int) round($fuelRub),
            'toll_km' => round($tollKm, 1),
            'toll_rub' => (int) round($tollRub),
            'total_rub' => (int) round($total),
            'seats' => $seats,
            'seat_cap' => self::seatCap($total, $seats),
            'rub_per_km' => $km > 0 ? round($total / $km, 2) : 0.0,
        ];
    }

    public static function seatCap(float $total, int $seats): int
    {
        return max(self::ROUND_TO, (int) (ceil($total / ($seats + 1) / self::ROUND_TO) * self::ROUND_TO));
    }

    /**
     * Цена для пассажира на его отрезке.
     *
     * @param int $seatPrice цена места на весь маршрут, выставленная водителем
     * @param float $rubPerKm стоимость километра для водителя (из tripCost)
     * @param float $detourKm лишние километры ради этого пассажира
     * @return array{price: int, share: float, base: int, detour: int, seats: int}
     */
    public static function passengerPrice(int $seatPrice, float $tripDistanceM, float $segmentDistanceM, float $rubPerKm, float $detourKm, int $seats): array
    {
        $share = $tripDistanceM > 0 ? min(1.0, max(0.0, $segmentDistanceM / $tripDistanceM)) : 1.0;
        $base = $seatPrice * $share;
        // Крюк оплачивает тот, ради кого он сделан, — по себестоимости, без наценки.
        $detour = max(0.0, $detourKm) * $rubPerKm;
        $perSeat = max(self::ROUND_TO, (int) (round(($base + $detour / $seats) / self::ROUND_TO) * self::ROUND_TO));

        return [
            'price' => $perSeat * $seats,
            'share' => round($share, 3),
            'base' => (int) round($base),
            'detour' => (int) round($detour),
            'seats' => $seats,
        ];
    }
}
