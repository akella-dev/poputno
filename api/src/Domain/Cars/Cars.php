<?php

declare(strict_types=1);

namespace App\Domain\Cars;

use Doctrine\DBAL\Connection;

final readonly class Cars
{
    public const array FUELS = ['ai92', 'ai95', 'diesel', 'lpg', 'electric'];

    public function __construct(private Connection $db)
    {
    }

    /** @return list<array<string, mixed>> */
    public function ofUser(string $userId): array
    {
        return array_map(self::present(...), $this->db->fetchAllAssociative(
            'SELECT * FROM cars WHERE user_id = ? AND NOT archived ORDER BY created_at',
            [$userId],
        ));
    }

    /** @return array<string, mixed>|null */
    public function find(string $id): ?array
    {
        $row = $this->db->fetchAssociative('SELECT * FROM cars WHERE id = ?', [$id]);

        return $row === false ? null : self::present($row);
    }

    /** @param array<string, mixed> $data */
    public function create(string $userId, array $data): string
    {
        return (string) $this->db->fetchOne(
            'INSERT INTO cars (user_id, brand, model, color, plate, fuel, consumption, seats)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
            [$userId, $data['brand'], $data['model'], $data['color'], $data['plate'], $data['fuel'], $data['consumption'], $data['seats']],
        );
    }

    /** @param array<string, mixed> $data */
    public function update(string $id, array $data): void
    {
        $this->db->executeStatement(
            'UPDATE cars SET brand = ?, model = ?, color = ?, plate = ?, fuel = ?, consumption = ?, seats = ? WHERE id = ?',
            [$data['brand'], $data['model'], $data['color'], $data['plate'], $data['fuel'], $data['consumption'], $data['seats'], $id],
        );
    }

    /** Машину с поездками не удаляем — архивируем, чтобы история поездок не ломалась. */
    public function archive(string $id): void
    {
        $this->db->executeStatement('UPDATE cars SET archived = true WHERE id = ?', [$id]);
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function present(array $row): array
    {
        return [
            'id' => $row['id'],
            'user_id' => $row['user_id'],
            'brand' => $row['brand'],
            'model' => $row['model'],
            'color' => $row['color'],
            'plate' => $row['plate'],
            'fuel' => $row['fuel'],
            'consumption' => (float) $row['consumption'],
            'seats' => (int) $row['seats'],
        ];
    }
}
