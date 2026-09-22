<?php

declare(strict_types=1);

namespace App\Domain\Matching;

/** Лучший способ вставить пассажира в маршрут водителя. */
final readonly class Plan
{
    public function __construct(
        public Option $pickup,
        public Option $dropoff,
        /** Лишнее время водителя, с. */
        public float $detourS,
        /** Лишние километры водителя, м. */
        public float $detourM,
        /** M-координата (секунды от отправления) момента посадки. */
        public float $pickupAtS,
        /** То же для высадки — с учётом задержки из-за крюка на посадке. */
        public float $dropoffAtS,
        public float $score,
    ) {
    }
}
