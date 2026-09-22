<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use App\Http\ApiException;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;

/**
 * Содержимое сервиса глазами модератора: поездки, отзывы и тревожные кнопки.
 *
 * Отзыв — единственное, что админка удаляет: он влияет на репутацию, и
 * оскорбление в нём чинится только удалением. Поездки не удаляются, а
 * отменяются: у них есть пассажиры, которых надо предупредить.
 */
final readonly class Content
{
    public function __construct(private Connection $db)
    {
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function trips(array $filters): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($filters['status'])) {
            $where[] = 't.status = ?';
            $params[] = (string) $filters['status'];
        }
        if (!empty($filters['q'])) {
            $where[] = '(t.origin_label ILIKE ? OR t.dest_label ILIKE ? OR u.name ILIKE ?)';
            $like = '%' . str_replace(['%', '_'], ['\%', '\_'], (string) $filters['q']) . '%';
            $params = [...$params, $like, $like, $like];
        }
        if (!empty($filters['driver'])) {
            $where[] = 't.driver_id = ?';
            $params[] = (string) $filters['driver'];
        }
        [$limit, $offset] = self::page($filters);

        $total = (int) $this->db->fetchOne(
            'SELECT count(*) FROM trips t JOIN users u ON u.id = t.driver_id WHERE ' . implode(' AND ', $where),
            $params,
        );
        $rows = $this->db->fetchAllAssociative(
            'SELECT t.id, t.origin_label, t.dest_label, t.departure_at, t.status, t.price,
                    t.seats_total, t.seats_free, t.created_at,
                    u.id AS driver_id, u.name AS driver_name,
                    (SELECT count(*) FROM bookings b WHERE b.trip_id = t.id AND b.status IN (\'pending\', \'confirmed\')) AS bookings
               FROM trips t JOIN users u ON u.id = t.driver_id
              WHERE ' . implode(' AND ', $where) . '
              ORDER BY t.departure_at DESC LIMIT ? OFFSET ?',
            [...$params, $limit, $offset],
        );

        return ['items' => array_map(self::iso(...), $rows), 'total' => $total];
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function reviews(array $filters): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($filters['low'])) {
            // Разбор жалоб начинается с одной и двух звёзд.
            $where[] = 'r.rating <= 2';
        }
        if (!empty($filters['q'])) {
            $where[] = '(r.text ILIKE ? OR a.name ILIKE ? OR tg.name ILIKE ?)';
            $like = '%' . str_replace(['%', '_'], ['\%', '\_'], (string) $filters['q']) . '%';
            $params = [...$params, $like, $like, $like];
        }
        [$limit, $offset] = self::page($filters);

        $sql = ' FROM reviews r JOIN users a ON a.id = r.author_id JOIN users tg ON tg.id = r.target_id
                 WHERE ' . implode(' AND ', $where);
        $total = (int) $this->db->fetchOne('SELECT count(*)' . $sql, $params);
        $rows = $this->db->fetchAllAssociative(
            'SELECT r.id, r.rating, r.text, r.role, r.created_at, r.trip_id,
                    a.id AS author_id, a.name AS author_name, tg.id AS target_id, tg.name AS target_name'
            . $sql . ' ORDER BY r.created_at DESC LIMIT ? OFFSET ?',
            [...$params, $limit, $offset],
        );

        return ['items' => array_map(self::iso(...), $rows), 'total' => $total];
    }

    /** @return array{author_id: string, target_id: string, rating: int, text: ?string} */
    public function review(string $id): array
    {
        $row = $this->db->fetchAssociative(
            'SELECT author_id, target_id, rating, text FROM reviews WHERE id = ?',
            [$id],
        ) ?: throw ApiException::notFound('review');

        return [
            'author_id' => (string) $row['author_id'],
            'target_id' => (string) $row['target_id'],
            'rating' => (int) $row['rating'],
            'text' => $row['text'] === null ? null : (string) $row['text'],
        ];
    }

    public function deleteReview(string $id): void
    {
        $this->db->executeStatement('DELETE FROM reviews WHERE id = ?', [$id]);
    }

    /**
     * Тревожные кнопки за последние недели: по ним модератор звонит первым.
     *
     * @return list<array<string, mixed>>
     */
    public function safety(): array
    {
        return array_map(self::iso(...), $this->db->fetchAllAssociative(
            "SELECT s.id, s.created_at, s.trip_id, u.id AS user_id, u.name AS user_name, u.phone,
                    t.origin_label, t.dest_label, t.status,
                    ST_Y(s.point::geometry) AS lat, ST_X(s.point::geometry) AS lon
               FROM sos_events s JOIN users u ON u.id = s.user_id JOIN trips t ON t.id = s.trip_id
              WHERE s.created_at > now() - interval '30 days'
              ORDER BY s.created_at DESC LIMIT 50",
        ));
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{0: int, 1: int}
     */
    private static function page(array $filters): array
    {
        return [
            min(max((int) ($filters['limit'] ?? 25), 1), 100),
            max((int) ($filters['offset'] ?? 0), 0),
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function iso(array $row): array
    {
        foreach ($row as $key => $value) {
            if (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/', $value) === 1) {
                $row[$key] = (new DateTimeImmutable($value))->format(DATE_ATOM);
            }
        }

        return $row;
    }
}
