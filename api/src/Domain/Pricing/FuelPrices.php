<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use Doctrine\DBAL\Connection;

final class FuelPrices
{
    /** @var array<string, float>|null */
    private ?array $prices = null;

    public function __construct(private readonly Connection $db)
    {
    }

    public function of(string $fuel): float
    {
        $this->prices ??= array_map('floatval', $this->db->fetchAllKeyValue('SELECT fuel, price FROM fuel_prices'));

        return $this->prices[$fuel] ?? throw new \InvalidArgumentException("Нет цены для топлива {$fuel}");
    }

    /** @return array<string, float> */
    public function all(): array
    {
        $this->of('ai95');

        return $this->prices ?? [];
    }
}
