<?php

declare(strict_types=1);

namespace App\Domain\Matching;

use App\Domain\Geo\Point;

/**
 * Вариант точки посадки или высадки: своя точка пассажира («door») или точка
 * остановки OSM. Добраться до неё — пешком или, если пассажир искал целый
 * город, городским транспортом (оценка).
 */
final readonly class Option
{
    /** Пешком дольше не предлагаем, с. */
    public const float MAX_WALK_S = 900.0;

    /** Через город на транспорте — не дольше, с. */
    public const float MAX_TRANSIT_S = 3600.0;

    public function __construct(
        public string $key,
        public Point $point,
        public string $kind,
        public ?string $name,
        /** Время добраться до точки (или от неё до цели), с. */
        public float $walkS,
        public float $walkM,
        /** walk | transit */
        public string $mode = 'walk',
    ) {
    }

    public function tooFar(): bool
    {
        return $this->walkS > ($this->mode === 'transit' ? self::MAX_TRANSIT_S : self::MAX_WALK_S);
    }
}
