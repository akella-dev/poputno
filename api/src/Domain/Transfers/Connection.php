<?php

declare(strict_types=1);

namespace App\Domain\Transfers;

/** Связь для CSA: поездка едет из узла `from` в узел `to`, время — unix-секунды. */
final readonly class Connection
{
    public function __construct(
        public string $trip,
        public int $from,
        public int $to,
        public int $dep,
        public int $arr,
    ) {
    }
}
