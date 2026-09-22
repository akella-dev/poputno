<?php

declare(strict_types=1);

namespace App\Domain\Users;

use Doctrine\DBAL\Connection;

final readonly class Users
{
    public const array PREF_KEYS = ['chat', 'music', 'smoking', 'pets'];

    public function __construct(private Connection $db)
    {
    }

    public function create(string $email, string $passwordHash, string $name, string $locale = 'ru'): string
    {
        return (string) $this->db->fetchOne(
            'INSERT INTO users (email, password_hash, name, avatar_seed, locale) VALUES (?, ?, ?, ?, ?) RETURNING id',
            [$email, $passwordHash, $name, bin2hex(random_bytes(6)), $locale],
        );
    }

    public function emailTaken(string $email): bool
    {
        return (bool) $this->db->fetchOne('SELECT 1 FROM users WHERE email = ?', [$email]);
    }

    /** @return array{id: string, password_hash: string, role: string, blocked_at: ?string, blocked_reason: ?string}|null */
    public function credentials(string $email): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT id, password_hash, role, blocked_at, blocked_reason FROM users WHERE email = ?',
            [$email],
        );

        return $row === false ? null : [
            'id' => (string) $row['id'],
            'password_hash' => (string) $row['password_hash'],
            'role' => (string) $row['role'],
            'blocked_at' => $row['blocked_at'] === null ? null : (string) $row['blocked_at'],
            'blocked_reason' => $row['blocked_reason'] === null ? null : (string) $row['blocked_reason'],
        ];
    }

    /** Отметка «был онлайн»: по ней админка считает, сколько людей на сайте. */
    public function touch(string $id): void
    {
        $this->db->executeStatement('UPDATE users SET last_seen_at = now() WHERE id = ?', [$id]);
    }

    public function updatePasswordHash(string $id, string $hash): void
    {
        $this->db->executeStatement('UPDATE users SET password_hash = ? WHERE id = ?', [$hash, $id]);
    }

    /**
     * Свой профиль — со всеми полями, включая контакты для SOS.
     *
     * @return array<string, mixed>|null
     */
    public function me(string $id): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT id, email, name, phone, bio, birth_year, avatar_seed, avatar_path, prefs, trusted_contacts, created_at, role
               FROM users WHERE id = ?',
            [$id],
        );
        if ($row === false) {
            return null;
        }

        return [
            'id' => $row['id'],
            'email' => $row['email'],
            'name' => $row['name'],
            'phone' => $row['phone'],
            'bio' => $row['bio'],
            'birth_year' => $row['birth_year'] === null ? null : (int) $row['birth_year'],
            'avatar_seed' => $row['avatar_seed'],
            'avatar_url' => Avatars::url($row['avatar_path']),
            'prefs' => json_decode((string) $row['prefs'], true) ?: new \stdClass(),
            'trusted_contacts' => json_decode((string) $row['trusted_contacts'], true) ?: [],
            'created_at' => $row['created_at'],
            // Роль нужна интерфейсу только чтобы показать ссылку в админку;
            // доступ всё равно проверяет API на каждом запросе.
            'role' => $row['role'],
        ] + $this->stats($id);
    }

    /**
     * Публичная карточка: без email и телефона.
     *
     * @return array<string, mixed>|null
     */
    public function publicProfile(string $id): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT id, name, bio, birth_year, avatar_seed, avatar_path, prefs, created_at FROM users WHERE id = ?',
            [$id],
        );
        if ($row === false) {
            return null;
        }

        return [
            'id' => $row['id'],
            'name' => $row['name'],
            'bio' => $row['bio'],
            'age' => $row['birth_year'] === null ? null : (int) date('Y') - (int) $row['birth_year'],
            'avatar_seed' => $row['avatar_seed'],
            'avatar_url' => Avatars::url($row['avatar_path']),
            'prefs' => json_decode((string) $row['prefs'], true) ?: new \stdClass(),
            'created_at' => $row['created_at'],
        ] + $this->stats($id);
    }

    /** @return array{rating: float|null, reviews_count: int, trips_as_driver: int, trips_as_passenger: int} */
    public function stats(string $id): array
    {
        $row = $this->db->fetchAssociative(
            "SELECT
                (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE target_id = :id) AS rating,
                (SELECT count(*) FROM reviews WHERE target_id = :id) AS reviews_count,
                (SELECT count(*) FROM trips WHERE driver_id = :id AND status = 'completed') AS trips_as_driver,
                (SELECT count(*) FROM bookings WHERE passenger_id = :id AND status = 'completed') AS trips_as_passenger",
            ['id' => $id],
        ) ?: [];

        return [
            'rating' => isset($row['rating']) ? (float) $row['rating'] : null,
            'reviews_count' => (int) ($row['reviews_count'] ?? 0),
            'trips_as_driver' => (int) ($row['trips_as_driver'] ?? 0),
            'trips_as_passenger' => (int) ($row['trips_as_passenger'] ?? 0),
        ];
    }

    /** @param array<string, mixed> $fields только разрешённые колонки */
    public function update(string $id, array $fields): void
    {
        $allowed = ['name', 'phone', 'bio', 'birth_year', 'prefs', 'trusted_contacts'];
        $sets = [];
        $params = [];
        foreach ($fields as $column => $value) {
            if (!in_array($column, $allowed, true)) {
                continue;
            }
            $sets[] = $column . ' = ?';
            $params[] = is_array($value) ? json_encode($value, JSON_UNESCAPED_UNICODE) : $value;
        }
        if ($sets === []) {
            return;
        }
        $params[] = $id;
        $this->db->executeStatement('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?', $params);
    }

    /** @return list<array{name: string, email: string}> */
    public function trustedContacts(string $id): array
    {
        $raw = $this->db->fetchOne('SELECT trusted_contacts FROM users WHERE id = ?', [$id]);

        return is_string($raw) ? (json_decode($raw, true) ?: []) : [];
    }

    public function name(string $id): string
    {
        return (string) $this->db->fetchOne('SELECT name FROM users WHERE id = ?', [$id]);
    }

    public function email(string $id): string
    {
        return (string) $this->db->fetchOne('SELECT email FROM users WHERE id = ?', [$id]);
    }

    /** Язык, на котором человеку писать уведомления и письма. */
    public function locale(string $id): string
    {
        return (string) ($this->db->fetchOne('SELECT locale FROM users WHERE id = ?', [$id]) ?: 'ru');
    }

    /**
     * Запоминаем язык, на котором человек пользуется сайтом. Запрос без
     * изменений ничего не пишет: строка обновляется, только если язык сменился.
     */
    public function rememberLocale(string $id, string $locale): void
    {
        $this->db->executeStatement('UPDATE users SET locale = ? WHERE id = ? AND locale <> ?', [$locale, $id, $locale]);
    }
}
