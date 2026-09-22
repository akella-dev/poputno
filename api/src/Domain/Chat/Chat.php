<?php

declare(strict_types=1);

namespace App\Domain\Chat;

use App\Domain\Geocoding\Places;
use App\Domain\Notifications\Notifier;
use App\Domain\Users\Avatars;
use App\Http\ApiException;
use App\I18n\Translator;
use App\Infrastructure\Realtime;
use Doctrine\DBAL\Connection;

/**
 * Переписка водителя с каждым пассажиром отдельно: диалог = поездка + пассажир.
 * Задать вопрос водителю можно и до брони: где встретиться, можно ли с багажом.
 */
final readonly class Chat
{
    /** Диалог по одной поездке столько не живёт; больше — только история. */
    private const int LIMIT = 500;

    public function __construct(
        private Connection $db,
        private Realtime $realtime,
        private Translator $translator,
        private Notifier $notifier,
    ) {
    }

    /** Подписи поездки на языке запроса (см. Places::labelSql). */
    private function labels(): string
    {
        $locale = $this->translator->locale();

        return Places::labelSql('t.origin_label', 't.origin', $locale) . ' AS origin_label, '
            . Places::labelSql('t.dest_label', 't.dest', $locale) . ' AS dest_label';
    }

    /** @return list<array<string, mixed>> */
    public function threads(string $userId): array
    {
        $rows = $this->db->fetchAllAssociative(
            'SELECT DISTINCT ON (m.trip_id, m.passenger_id)
                    m.trip_id, m.passenger_id, m.body AS last_body, m.created_at AS last_at, m.sender_id AS last_sender,
                    m.attachment->>\'kind\' AS last_kind, m.attachment->>\'name\' AS last_name,
                    t.driver_id, ' . $this->labels() . ', t.departure_at, t.status,
                    CASE WHEN t.driver_id = :u THEN p.name ELSE d.name END AS peer_name,
                    CASE WHEN t.driver_id = :u THEN p.avatar_seed ELSE d.avatar_seed END AS peer_seed,
                    CASE WHEN t.driver_id = :u THEN p.avatar_path ELSE d.avatar_path END AS peer_avatar,
                    CASE WHEN t.driver_id = :u THEN p.id ELSE d.id END AS peer_id,
                    (SELECT count(*) FROM messages x
                      WHERE x.trip_id = m.trip_id AND x.passenger_id = m.passenger_id
                        AND x.sender_id <> :u AND x.read_at IS NULL) AS unread
               FROM messages m
               JOIN trips t ON t.id = m.trip_id
               JOIN users p ON p.id = m.passenger_id
               JOIN users d ON d.id = t.driver_id
              WHERE t.driver_id = :u OR m.passenger_id = :u
              ORDER BY m.trip_id, m.passenger_id, m.id DESC',
            ['u' => $userId],
        );
        usort($rows, static fn (array $a, array $b): int => strcmp((string) $b['last_at'], (string) $a['last_at']));

        return array_map(static fn (array $r): array => [
            'trip_id' => $r['trip_id'],
            'passenger_id' => $r['passenger_id'],
            'route' => $r['origin_label'] . ' → ' . $r['dest_label'],
            'departure_at' => (new \DateTimeImmutable((string) $r['departure_at']))->format(DATE_ATOM),
            'status' => $r['status'],
            'peer' => ['id' => $r['peer_id'], 'name' => $r['peer_name'], 'avatar_seed' => $r['peer_seed'], 'avatar_url' => Avatars::url($r['peer_avatar'])],
            'role' => $r['driver_id'] === $userId ? 'driver' : 'passenger',
            'last' => [
                'body' => $r['last_body'],
                'kind' => $r['last_kind'] ?? 'text',
                'name' => $r['last_name'],
                // ISO 8601, а не «как в базе»: Safari строку из Postgres не разбирает.
                'at' => (new \DateTimeImmutable((string) $r['last_at']))->format(DATE_ATOM),
                'mine' => $r['last_sender'] === $userId,
            ],
            'unread' => (int) $r['unread'],
        ], $rows);
    }

    /** @return array{messages: list<array<string, mixed>>, peer: array<string, mixed>, route: string, trip: array<string, mixed>} */
    public function thread(string $tripId, string $passengerId, string $viewerId): array
    {
        $trip = $this->access($tripId, $passengerId, $viewerId);
        $peerId = $viewerId === $trip['driver_id'] ? $passengerId : (string) $trip['driver_id'];
        $read = $this->db->executeStatement(
            'UPDATE messages SET read_at = now() WHERE trip_id = ? AND passenger_id = ? AND sender_id <> ? AND read_at IS NULL',
            [$tripId, $passengerId, $viewerId],
        );
        // Галочки у собеседника должны позеленеть сразу, а не после его F5.
        if ($read > 0) {
            $this->realtime->emit(['user:' . $peerId], 'message.read', ['trip_id' => $tripId, 'passenger_id' => $passengerId]);
        }
        $peer = $this->db->fetchAssociative('SELECT id, name, avatar_seed, avatar_path FROM users WHERE id = ?', [$peerId]) ?: [];
        if ($peer !== []) {
            $peer['avatar_url'] = Avatars::url($peer['avatar_path']);
            unset($peer['avatar_path']);
        }
        $messages = $this->db->fetchAllAssociative(
            'SELECT id, sender_id, body, attachment, created_at, read_at FROM messages
              WHERE trip_id = ? AND passenger_id = ? ORDER BY id LIMIT ' . self::LIMIT,
            [$tripId, $passengerId],
        );

        return [
            'messages' => array_map(static fn (array $r): array => self::present($r, $tripId, $passengerId), $messages),
            'peer' => $peer,
            'route' => $trip['origin_label'] . ' → ' . $trip['dest_label'],
            // Контекст диалога: о чём речь, видно без перехода на поездку.
            'trip' => [
                'id' => $tripId,
                'origin' => $trip['origin_label'],
                'dest' => $trip['dest_label'],
                'departure_at' => (new \DateTimeImmutable((string) $trip['departure_at']))->format(DATE_ATOM),
                'status' => $trip['status'],
                'role' => $viewerId === $trip['driver_id'] ? 'driver' : 'passenger',
                'booking' => $this->booking($tripId, $passengerId),
            ],
        ];
    }

    /**
     * @param array<string, mixed>|null $attachment метаданные файла (см. Attachments::store)
     * @return array<string, mixed>
     */
    public function send(string $tripId, string $passengerId, string $senderId, ?string $body, ?array $attachment = null): array
    {
        $trip = $this->access($tripId, $passengerId, $senderId);
        $row = $this->db->fetchAssociative(
            'INSERT INTO messages (trip_id, passenger_id, sender_id, body, attachment) VALUES (?, ?, ?, ?, ?)
             RETURNING id, sender_id, body, attachment, created_at, read_at',
            [$tripId, $passengerId, $senderId, $body, $attachment === null ? null : json_encode($attachment, JSON_UNESCAPED_UNICODE)],
        ) ?: [];
        $message = self::present($row, $tripId, $passengerId) + ['trip_id' => $tripId, 'passenger_id' => $passengerId];
        $peerId = $senderId === $trip['driver_id'] ? $passengerId : (string) $trip['driver_id'];
        $this->realtime->emit(['user:' . $trip['driver_id'], 'user:' . $passengerId], 'message', $message);
        $this->announce($peerId, $senderId, $tripId, $passengerId, $trip['origin_label'] . ' → ' . $trip['dest_label'], $message);

        return $message;
    }

    /**
     * Метаданные вложения — после проверки доступа к переписке.
     *
     * @return array<string, mixed>
     */
    public function attachment(string $tripId, string $passengerId, string $viewerId, int $messageId): array
    {
        $this->access($tripId, $passengerId, $viewerId);
        $raw = $this->db->fetchOne(
            'SELECT attachment FROM messages WHERE id = ? AND trip_id = ? AND passenger_id = ?',
            [$messageId, $tripId, $passengerId],
        );
        if (!is_string($raw)) {
            throw ApiException::notFound('file');
        }

        return (array) json_decode($raw, true);
    }

    public function unread(string $userId): int
    {
        return (int) $this->db->fetchOne(
            'SELECT count(*) FROM messages m JOIN trips t ON t.id = m.trip_id
              WHERE (t.driver_id = :u OR m.passenger_id = :u) AND m.sender_id <> :u AND m.read_at IS NULL',
            ['u' => $userId],
        );
    }

    /**
     * Уведомление о сообщении — одно на череду: пока прошлое не прочитано,
     * колокольчик и почта молчат. Иначе переписка из десяти реплик превращает
     * список уведомлений в копию диалога.
     *
     * @param array<string, mixed> $message
     */
    private function announce(string $peerId, string $senderId, string $tripId, string $passengerId, string $route, array $message): void
    {
        $waiting = (int) $this->db->fetchOne(
            'SELECT count(*) FROM messages WHERE trip_id = ? AND passenger_id = ? AND sender_id = ? AND read_at IS NULL AND id <> ?',
            [$tripId, $passengerId, $senderId, $message['id']],
        );
        if ($waiting > 0) {
            return;
        }
        /** @var array<string, mixed>|null $file */
        $file = $message['attachment'];
        $preview = (string) ($message['body'] ?? $file['name'] ?? '');
        $this->notifier->notify(
            $peerId,
            'message.new',
            [
                'sender' => (string) $this->db->fetchOne('SELECT name FROM users WHERE id = ?', [$senderId]),
                'route' => $route,
                'kind' => (string) ($file['kind'] ?? 'text'),
                'preview' => mb_substr($preview, 0, 120),
            ],
            "/messages?trip={$tripId}&passenger={$passengerId}",
        );
    }

    /**
     * Бронь пассажира в этой поездке — если есть: в диалоге видно место посадки.
     *
     * @return array<string, mixed>|null
     */
    private function booking(string $tripId, string $passengerId): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT status, seats, pickup_label, price FROM bookings
              WHERE trip_id = ? AND passenger_id = ? AND status <> \'cancelled\'
              ORDER BY created_at DESC LIMIT 1',
            [$tripId, $passengerId],
        );

        return $row === false ? null : [
            'status' => $row['status'],
            'seats' => (int) $row['seats'],
            'pickup' => $row['pickup_label'],
            'price' => (int) $row['price'],
        ];
    }

    /** @return array<string, mixed> */
    private function access(string $tripId, string $passengerId, string $viewerId): array
    {
        $trip = $this->db->fetchAssociative(
            'SELECT t.driver_id, t.departure_at, t.status, ' . $this->labels() . ' FROM trips t WHERE t.id = ?',
            [$tripId],
        );
        if ($trip === false || $trip['driver_id'] === $passengerId) {
            throw ApiException::notFound('chat');
        }
        if ($viewerId !== $trip['driver_id'] && $viewerId !== $passengerId) {
            throw ApiException::forbidden('error.foreign_chat');
        }

        return $trip;
    }

    /**
     * @param array<string, mixed> $r
     * @return array<string, mixed>
     */
    private static function present(array $r, string $tripId, string $passengerId): array
    {
        $file = is_string($r['attachment'] ?? null) ? (array) json_decode((string) $r['attachment'], true) : null;

        return [
            'id' => (int) $r['id'],
            'sender_id' => $r['sender_id'],
            'body' => $r['body'],
            'attachment' => $file === null ? null : self::file($file, $tripId, $passengerId, (int) $r['id']),
            'created_at' => (new \DateTimeImmutable((string) $r['created_at']))->format(DATE_ATOM),
            'read' => $r['read_at'] !== null,
        ];
    }

    /**
     * Вложение отдаётся не прямой ссылкой в том media, а через API: переписка
     * личная, и доступ к файлу проверяется так же, как к диалогу.
     *
     * @param array<string, mixed> $file
     * @return array<string, mixed>
     */
    private static function file(array $file, string $tripId, string $passengerId, int $id): array
    {
        $url = "/api/v1/chats/{$tripId}/{$passengerId}/files/{$id}";

        return [
            'kind' => $file['kind'],
            'name' => $file['name'],
            'mime' => $file['mime'],
            'size' => (int) $file['size'],
            'url' => $url,
            'thumb_url' => isset($file['thumb']) ? $url . '?size=thumb' : null,
            'width' => isset($file['width']) ? (int) $file['width'] : null,
            'height' => isset($file['height']) ? (int) $file['height'] : null,
        ];
    }
}
