<?php

declare(strict_types=1);

namespace App\Domain\Reviews;

use App\Domain\Geocoding\Places;
use App\Domain\Users\Avatars;
use App\Http\ApiException;
use App\I18n\Translator;
use Doctrine\DBAL\Connection;

final readonly class Reviews
{
    public function __construct(private Connection $db, private Translator $translator)
    {
    }

    /** @return list<array<string, mixed>> */
    public function about(string $userId, int $limit): array
    {
        return array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'rating' => (int) $r['rating'],
            'text' => $r['text'],
            'role' => $r['role'],
            'created_at' => $r['created_at'],
            'author' => ['id' => $r['author_id'], 'name' => $r['author_name'], 'avatar_seed' => $r['author_seed'], 'avatar_url' => Avatars::url($r['author_avatar'])],
            'route' => $r['origin_label'] . ' → ' . $r['dest_label'],
        ], $this->db->fetchAllAssociative(
            'SELECT r.id, r.rating, r.text, r.role, r.created_at, r.author_id,
                    u.name AS author_name, u.avatar_seed AS author_seed, u.avatar_path AS author_avatar,
                    ' . Places::labelSql('t.origin_label', 't.origin', $this->translator->locale()) . ' AS origin_label,
                    ' . Places::labelSql('t.dest_label', 't.dest', $this->translator->locale()) . ' AS dest_label
               FROM reviews r
               JOIN users u ON u.id = r.author_id
               JOIN trips t ON t.id = r.trip_id
              WHERE r.target_id = ?
              ORDER BY r.created_at DESC
              LIMIT ?',
            [$userId, $limit],
        ));
    }

    /**
     * Кого автор может оценить в этой поездке: водитель — пассажиров с
     * завершённой бронью, пассажир — водителя. Уже оценённые помечены.
     *
     * @return list<array<string, mixed>>
     */
    public function pending(string $tripId, string $authorId): array
    {
        $trip = $this->db->fetchAssociative('SELECT driver_id, status FROM trips WHERE id = ?', [$tripId]);
        if ($trip === false || $trip['status'] !== 'completed') {
            return [];
        }
        $isDriver = $trip['driver_id'] === $authorId;
        if (!$isDriver && !$this->wasPassenger($tripId, $authorId)) {
            return [];
        }
        $targets = $isDriver
            ? $this->db->fetchAllAssociative(
                "SELECT u.id, u.name, u.avatar_seed, u.avatar_path FROM bookings b JOIN users u ON u.id = b.passenger_id
                  WHERE b.trip_id = ? AND b.status = 'completed'",
                [$tripId],
            )
            : $this->db->fetchAllAssociative('SELECT id, name, avatar_seed, avatar_path FROM users WHERE id = ?', [$trip['driver_id']]);
        $done = array_flip(array_map('strval', $this->db->fetchFirstColumn(
            'SELECT target_id FROM reviews WHERE trip_id = ? AND author_id = ?',
            [$tripId, $authorId],
        )));

        return array_map(static fn (array $t): array => [
            'user' => ['id' => $t['id'], 'name' => $t['name'], 'avatar_seed' => $t['avatar_seed'], 'avatar_url' => Avatars::url($t['avatar_path'])],
            'role' => $isDriver ? 'passenger' : 'driver',
            'done' => isset($done[$t['id']]),
        ], $targets);
    }

    public function create(string $tripId, string $authorId, string $targetId, int $rating, ?string $text): void
    {
        $allowed = array_filter(
            $this->pending($tripId, $authorId),
            static fn (array $p): bool => $p['user']['id'] === $targetId,
        );
        $target = array_values($allowed)[0] ?? throw ApiException::forbidden('error.review_forbidden');
        if ($target['done']) {
            throw ApiException::conflict('already_reviewed');
        }
        $this->db->executeStatement(
            'INSERT INTO reviews (trip_id, author_id, target_id, role, rating, text) VALUES (?, ?, ?, ?, ?, ?)',
            [$tripId, $authorId, $targetId, $target['role'], $rating, $text],
        );
    }

    private function wasPassenger(string $tripId, string $userId): bool
    {
        return (bool) $this->db->fetchOne(
            "SELECT 1 FROM bookings WHERE trip_id = ? AND passenger_id = ? AND status = 'completed'",
            [$tripId, $userId],
        );
    }
}
