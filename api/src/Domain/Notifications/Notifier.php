<?php

declare(strict_types=1);

namespace App\Domain\Notifications;

use App\Domain\Users\Users;
use App\I18n\Translator;
use App\Infrastructure\EventBus;
use App\Infrastructure\Realtime;
use Doctrine\DBAL\Connection;

/**
 * Уведомления в трёх видах: запись в «колокольчик», мгновенный push через
 * Socket.io и, для важного, письмо — оно уходит через worker, чтобы HTTP-запрос
 * не ждал SMTP.
 *
 * Уведомление хранит тип и параметры, текст — `notify.{type}.title|body` в
 * `lang/*.php`. В «колокольчике» он переводится на язык страницы, в push и
 * письме — на язык получателя. Колонки title/body — снимок на языке
 * получателя: для старых записей без параметров.
 */
final readonly class Notifier
{
    public function __construct(
        private Connection $db,
        private Realtime $realtime,
        private EventBus $events,
        private Users $users,
        private Translator $translator,
    ) {
    }

    /** @param array<string, scalar|null> $params */
    public function notify(string $userId, string $type, array $params = [], ?string $link = null, bool $email = false): void
    {
        [$title, $body] = $this->render($type, $params, $this->users->locale($userId));
        $id = (int) $this->db->fetchOne(
            'INSERT INTO notifications (user_id, type, title, body, params, link) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
            [$userId, $type, $title, $body, json_encode($params, JSON_UNESCAPED_UNICODE), $link],
        );
        $this->realtime->emit(['user:' . $userId], 'notification', [
            'id' => $id,
            'type' => $type,
            'title' => $title,
            'body' => $body,
            'link' => $link,
            'created_at' => (new \DateTimeImmutable())->format(DATE_ATOM),
        ]);
        if ($email) {
            $this->events->publish('mail.user', ['user_id' => $userId, 'type' => $type, 'params' => $params, 'link' => $link]);
        }
    }

    /**
     * @param array<string, scalar|null> $params
     * @return array{0: string, 1: string} заголовок и текст
     */
    public function render(string $type, array $params, ?string $locale = null): array
    {
        return [
            $this->translator->t("notify.{$type}.title", $params, $locale),
            $this->translator->t("notify.{$type}.body", $params, $locale),
        ];
    }

    /** @return array{items: list<array<string, mixed>>, unread: int} */
    public function list(string $userId, int $limit = 30): array
    {
        $items = $this->db->fetchAllAssociative(
            'SELECT id, type, title, body, params, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ?',
            [$userId, $limit],
        );

        return [
            'items' => array_map(function (array $r): array {
                if ($r['params'] !== null) {
                    [$r['title'], $r['body']] = $this->render((string) $r['type'], (array) json_decode((string) $r['params'], true));
                }
                unset($r['params']);

                return ['id' => (int) $r['id']] + $r;
            }, $items),
            'unread' => (int) $this->db->fetchOne('SELECT count(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [$userId]),
        ];
    }

    /**
     * Объявление всем: текст пишет сотрудник, поэтому он хранится как есть и
     * ничего не переводит — параметров у такой записи нет.
     *
     * Вставляем одним запросом, а мгновенно показываем только тем, кто сейчас
     * на сайте: рассылка отдельного события в каждую комнату стоила бы дороже
     * пользы — остальные увидят объявление при следующем обновлении списка.
     */
    public function broadcast(string $title, string $body, ?string $link = null): int
    {
        $count = (int) $this->db->executeStatement(
            "INSERT INTO notifications (user_id, type, title, body, link)
             SELECT id, 'announcement', ?, ?, ? FROM users WHERE blocked_at IS NULL",
            [$title, $body, $link],
        );

        $online = $this->db->fetchFirstColumn(
            "SELECT id FROM users WHERE last_seen_at > now() - interval '5 minutes' AND blocked_at IS NULL LIMIT 500",
        );
        if ($online !== []) {
            $this->realtime->emit(
                array_map(static fn (mixed $id): string => 'user:' . $id, $online),
                'notification',
                [
                    'id' => 0,
                    'type' => 'announcement',
                    'title' => $title,
                    'body' => $body,
                    'link' => $link,
                    'created_at' => (new \DateTimeImmutable())->format(DATE_ATOM),
                ],
            );
        }

        return $count;
    }

    public function markAllRead(string $userId): void
    {
        $this->db->executeStatement('UPDATE notifications SET read_at = now() WHERE user_id = ? AND read_at IS NULL', [$userId]);
    }
}
