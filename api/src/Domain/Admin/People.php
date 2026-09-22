<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use App\Domain\Auth\SessionStore;
use App\Domain\Users\Avatars;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;

/**
 * Люди глазами админки: поиск, карточка, справка и меры (роль, блокировка,
 * выход со всех устройств).
 *
 * Личное отдаётся по принципу «ровно столько, сколько нужно для задачи»:
 * в списке — имя и почта, в карточке — ещё телефон и активность, содержимое
 * переписки — только отдельным действием, с основанием и записью в аудит.
 */
final readonly class People
{
    public function __construct(private Connection $db, private SessionStore $sessions)
    {
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function search(array $filters): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($filters['q'])) {
            $where[] = '(u.name ILIKE ? OR u.email::text ILIKE ? OR u.phone ILIKE ?)';
            $like = '%' . str_replace(['%', '_'], ['\%', '\_'], (string) $filters['q']) . '%';
            $params = [$like, $like, $like];
        }
        if (!empty($filters['role'])) {
            $where[] = $filters['role'] === 'staff' ? "u.role <> 'user'" : 'u.role = ?';
            if ($filters['role'] !== 'staff') {
                $params[] = (string) $filters['role'];
            }
        }
        if (!empty($filters['blocked'])) {
            $where[] = 'u.blocked_at IS NOT NULL';
        }
        $limit = min(max((int) ($filters['limit'] ?? 25), 1), 100);
        $offset = max((int) ($filters['offset'] ?? 0), 0);

        $total = (int) $this->db->fetchOne(
            'SELECT count(*) FROM users u WHERE ' . implode(' AND ', $where),
            $params,
        );

        $rows = $this->db->fetchAllAssociative(
            'SELECT u.id, u.name, u.email, u.role, u.avatar_seed, u.avatar_path, u.created_at,
                    u.blocked_at, u.blocked_reason, u.last_seen_at,
                    (SELECT count(*) FROM trips t WHERE t.driver_id = u.id) AS trips,
                    (SELECT count(*) FROM bookings b WHERE b.passenger_id = u.id) AS bookings,
                    (SELECT round(avg(rating)::numeric, 1) FROM reviews r WHERE r.target_id = u.id) AS rating
               FROM users u
              WHERE ' . implode(' AND ', $where) . '
              ORDER BY ' . self::order((string) ($filters['sort'] ?? 'created')) . '
              LIMIT ? OFFSET ?',
            [...$params, $limit, $offset],
        );

        return ['items' => array_map(self::row(...), $rows), 'total' => $total];
    }

    /** @return array<string, mixed> */
    public function card(string $id): array
    {
        $row = $this->db->fetchAssociative(
            'SELECT u.id, u.name, u.email, u.phone, u.bio, u.birth_year, u.role, u.locale,
                    u.avatar_seed, u.avatar_path, u.created_at, u.blocked_at, u.blocked_reason,
                    u.last_seen_at, u.totp_secret IS NOT NULL AS totp,
                    (SELECT count(*) FROM trips t WHERE t.driver_id = u.id) AS trips,
                    (SELECT count(*) FROM bookings b WHERE b.passenger_id = u.id) AS bookings,
                    (SELECT count(*) FROM ride_requests r WHERE r.passenger_id = u.id) AS requests,
                    (SELECT count(*) FROM messages m WHERE m.sender_id = u.id) AS messages,
                    (SELECT count(*) FROM reviews r WHERE r.target_id = u.id) AS reviews,
                    (SELECT round(avg(rating)::numeric, 1) FROM reviews r WHERE r.target_id = u.id) AS rating,
                    (SELECT count(*) FROM cars c WHERE c.user_id = u.id AND NOT c.archived) AS cars
               FROM users u WHERE u.id = ?',
            [$id],
        );
        if ($row === false) {
            return [];
        }

        // Последние поездки и брони — то, с чем поддержка работает каждый день;
        // на них основания не спрашиваем, в отличие от полной справки.
        $trips = $this->db->fetchAllAssociative(
            'SELECT id, origin_label, dest_label, departure_at, status, price
               FROM trips WHERE driver_id = ? ORDER BY departure_at DESC LIMIT 5',
            [$id],
        );
        $bookings = $this->db->fetchAllAssociative(
            'SELECT b.id, b.status, b.seats, b.price, t.id AS trip_id,
                    t.origin_label, t.dest_label, t.departure_at
               FROM bookings b JOIN trips t ON t.id = b.trip_id
              WHERE b.passenger_id = ? ORDER BY t.departure_at DESC LIMIT 5',
            [$id],
        );

        return self::row($row) + [
            'recent_trips' => array_map(self::dates(...), $trips),
            'recent_bookings' => array_map(self::dates(...), $bookings),
            'phone' => $row['phone'],
            'bio' => $row['bio'],
            'birth_year' => $row['birth_year'] === null ? null : (int) $row['birth_year'],
            'locale' => $row['locale'],
            'totp' => (bool) $row['totp'],
            'requests' => (int) $row['requests'],
            'messages' => (int) $row['messages'],
            'reviews' => (int) $row['reviews'],
            'cars' => (int) $row['cars'],
            'sessions' => $this->sessions->count($id),
        ];
    }

    /**
     * Справка по человеку: всё, что сервис о нём хранит, одним ответом —
     * аккаунт, техника, поездки, брони, запросы, отзывы, входы и адреса.
     * Содержимого переписки здесь нет: для него отдельное действие.
     *
     * @return array<string, mixed>
     */
    public function dossier(string $id): array
    {
        $trips = $this->db->fetchAllAssociative(
            'SELECT id, origin_label, dest_label, departure_at, arrival_at, status, seats_total, price, created_at
               FROM trips WHERE driver_id = ? ORDER BY departure_at DESC LIMIT 200',
            [$id],
        );
        $bookings = $this->db->fetchAllAssociative(
            'SELECT b.id, b.status, b.seats, b.price, b.pickup_label, b.dropoff_label, b.created_at,
                    t.id AS trip_id, t.departure_at, t.origin_label, t.dest_label, d.name AS driver_name, d.id AS driver_id
               FROM bookings b JOIN trips t ON t.id = b.trip_id JOIN users d ON d.id = t.driver_id
              WHERE b.passenger_id = ? ORDER BY t.departure_at DESC LIMIT 200',
            [$id],
        );
        $requests = $this->db->fetchAllAssociative(
            'SELECT id, origin_label, dest_label, window_start, window_end, seats, status, created_at
               FROM ride_requests WHERE passenger_id = ? ORDER BY created_at DESC LIMIT 200',
            [$id],
        );
        $cars = $this->db->fetchAllAssociative(
            'SELECT id, brand, model, color, plate, fuel, seats, archived, created_at FROM cars WHERE user_id = ?',
            [$id],
        );
        $reviews = $this->db->fetchAllAssociative(
            'SELECT r.id, r.rating, r.text, r.role, r.created_at, a.name AS author_name, a.id AS author_id
               FROM reviews r JOIN users a ON a.id = r.author_id
              WHERE r.target_id = ? ORDER BY r.created_at DESC LIMIT 100',
            [$id],
        );
        // Переписка — только цифры: сколько, с кем и когда.
        $chats = $this->db->fetchAllAssociative(
            'SELECT m.trip_id, m.passenger_id, count(*) AS messages, min(m.created_at) AS first_at, max(m.created_at) AS last_at,
                    count(*) FILTER (WHERE m.attachment IS NOT NULL) AS files,
                    t.origin_label, t.dest_label, t.departure_at
               FROM messages m JOIN trips t ON t.id = m.trip_id
              WHERE m.sender_id = ? OR m.passenger_id = ? OR t.driver_id = ?
              GROUP BY m.trip_id, m.passenger_id, t.origin_label, t.dest_label, t.departure_at
              ORDER BY max(m.created_at) DESC LIMIT 100',
            [$id, $id, $id],
        );
        // Входы и адреса — из журнала: записи старше срока хранения уже стёрты.
        $logins = $this->db->fetchAllAssociative(
            "SELECT at, message, ip, context FROM logs
              WHERE user_id = ? AND channel IN ('auth', 'security') ORDER BY id DESC LIMIT 100",
            [$id],
        );
        $addresses = $this->db->fetchAllAssociative(
            'SELECT ip::text AS ip, count(*) AS count, min(at) AS first_at, max(at) AS last_at
               FROM logs WHERE user_id = ? AND ip IS NOT NULL GROUP BY ip ORDER BY count DESC LIMIT 25',
            [$id],
        );
        $safety = $this->db->fetchAllAssociative(
            'SELECT s.created_at, s.trip_id, ST_Y(s.point::geometry) AS lat, ST_X(s.point::geometry) AS lon
               FROM sos_events s WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 50',
            [$id],
        );

        return [
            'user' => $this->card($id),
            'trips' => array_map(self::dates(...), $trips),
            'bookings' => array_map(self::dates(...), $bookings),
            'requests' => array_map(self::dates(...), $requests),
            'cars' => array_map(self::dates(...), $cars),
            'reviews' => array_map(self::dates(...), $reviews),
            'chats' => array_map(self::dates(...), $chats),
            'logins' => array_map(static fn (array $r): array => [
                'at' => (new DateTimeImmutable((string) $r['at']))->format(DATE_ATOM),
                'message' => (string) $r['message'],
                'ip' => $r['ip'],
                'context' => json_decode((string) $r['context'], true) ?: new \stdClass(),
            ], $logins),
            'addresses' => array_map(self::dates(...), $addresses),
            'safety' => array_map(self::dates(...), $safety),
            'generated_at' => (new DateTimeImmutable())->format(DATE_ATOM),
        ];
    }

    /**
     * Содержимое переписки — самое чувствительное, что есть в сервисе. Только
     * для роли admin, только с основанием и всегда со следом в аудите.
     *
     * @return list<array<string, mixed>>
     */
    public function messages(string $id, int $limit = 500): array
    {
        return array_map(self::dates(...), $this->db->fetchAllAssociative(
            'SELECT m.id, m.created_at, m.trip_id, m.passenger_id, m.sender_id, m.body,
                    m.attachment->>\'name\' AS file_name, m.read_at,
                    s.name AS sender_name, t.origin_label, t.dest_label
               FROM messages m
               JOIN users s ON s.id = m.sender_id
               JOIN trips t ON t.id = m.trip_id
              WHERE m.sender_id = ? OR m.passenger_id = ? OR t.driver_id = ?
              ORDER BY m.id DESC LIMIT ?',
            [$id, $id, $id, $limit],
        ));
    }

    public function setRole(string $id, string $role): void
    {
        $this->db->executeStatement('UPDATE users SET role = ? WHERE id = ?', [$role, $id]);
        // Роль сменилась — прежний замок админки больше не действует.
        $this->sessions->destroyAll($id);
    }

    public function block(string $id, string $reason): void
    {
        $this->db->executeStatement(
            'UPDATE users SET blocked_at = now(), blocked_reason = ? WHERE id = ?',
            [$reason, $id],
        );
        // Блокировка без выхода из сессий — это не блокировка.
        $this->sessions->destroyAll($id);
    }

    public function unblock(string $id): void
    {
        $this->db->executeStatement('UPDATE users SET blocked_at = NULL, blocked_reason = NULL WHERE id = ?', [$id]);
    }

    public function exists(string $id): bool
    {
        return (bool) $this->db->fetchOne('SELECT 1 FROM users WHERE id = ?', [$id]);
    }

    private static function order(string $sort): string
    {
        return match ($sort) {
            'seen' => 'u.last_seen_at DESC NULLS LAST',
            'name' => 'u.name',
            'trips' => 'trips DESC',
            default => 'u.created_at DESC',
        };
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function row(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'name' => (string) $row['name'],
            'email' => (string) $row['email'],
            'role' => (string) $row['role'],
            'avatar_seed' => (string) $row['avatar_seed'],
            'avatar_url' => Avatars::url($row['avatar_path'] ?? null),
            'created_at' => (new DateTimeImmutable((string) $row['created_at']))->format(DATE_ATOM),
            'blocked_at' => isset($row['blocked_at']) ? (new DateTimeImmutable((string) $row['blocked_at']))->format(DATE_ATOM) : null,
            'blocked_reason' => $row['blocked_reason'] ?? null,
            'last_seen_at' => isset($row['last_seen_at']) ? (new DateTimeImmutable((string) $row['last_seen_at']))->format(DATE_ATOM) : null,
            'trips' => (int) ($row['trips'] ?? 0),
            'bookings' => (int) ($row['bookings'] ?? 0),
            'rating' => isset($row['rating']) ? (float) $row['rating'] : null,
        ];
    }

    /**
     * Даты из Postgres — в ISO 8601: строку вида «2026-09-21 12:00:00+00»
     * Safari не разбирает. Узнаём их по виду, а не по имени колонки — имена
     * разные (created_at, window_start, departure_at).
     *
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function dates(array $row): array
    {
        foreach ($row as $key => $value) {
            if (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/', $value) === 1) {
                $row[$key] = (new DateTimeImmutable($value))->format(DATE_ATOM);
            }
        }

        return $row;
    }
}
