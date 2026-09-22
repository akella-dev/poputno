<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use DateTimeImmutable;
use Doctrine\DBAL\Connection;

/**
 * Метрики для сводки админки.
 *
 * Считаем в базе одним-двумя запросами на карточку: данных на учебном стенде
 * немного, а отдельное хранилище метрик пришлось бы поддерживать. Всё, что
 * связано с запросами (нагрузка, ошибки, медленные пути), берётся из таблицы
 * журнала — она же источник для страницы логов, и цифры не разъезжаются.
 */
final readonly class Stats
{
    public function __construct(private Connection $db)
    {
    }

    /** @return array<string, mixed> */
    public function overview(int $days = 14): array
    {
        return [
            'cards' => $this->cards(),
            'series' => $this->series($days),
            'funnel' => $this->funnel($days),
            'live' => $this->live(),
            'directions' => $this->directions(),
            'statuses' => $this->statuses(),
            'traffic' => $this->traffic(),
        ];
    }

    /**
     * Карточки: значение за неделю и сравнение с предыдущей — цифра без
     * динамики ничего не говорит.
     *
     * @return array<string, array{value: int, prev: int, total: int}>
     */
    public function cards(): array
    {
        $row = $this->db->fetchAssociative(<<<'SQL'
            SELECT
                (SELECT count(*) FROM users) AS users_total,
                (SELECT count(*) FROM users WHERE created_at > now() - interval '7 days') AS users_value,
                (SELECT count(*) FROM users WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days') AS users_prev,
                (SELECT count(*) FROM trips) AS trips_total,
                (SELECT count(*) FROM trips WHERE created_at > now() - interval '7 days') AS trips_value,
                (SELECT count(*) FROM trips WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days') AS trips_prev,
                (SELECT count(*) FROM bookings) AS bookings_total,
                (SELECT count(*) FROM bookings WHERE created_at > now() - interval '7 days') AS bookings_value,
                (SELECT count(*) FROM bookings WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days') AS bookings_prev,
                (SELECT count(*) FROM ride_requests) AS requests_total,
                (SELECT count(*) FROM ride_requests WHERE created_at > now() - interval '7 days') AS requests_value,
                (SELECT count(*) FROM ride_requests WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days') AS requests_prev,
                (SELECT count(*) FROM messages) AS messages_total,
                (SELECT count(*) FROM messages WHERE created_at > now() - interval '7 days') AS messages_value,
                (SELECT count(*) FROM messages WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days') AS messages_prev,
                (SELECT count(*) FROM reviews) AS reviews_total,
                (SELECT count(*) FROM reviews WHERE created_at > now() - interval '7 days') AS reviews_value,
                (SELECT count(*) FROM reviews WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days') AS reviews_prev
            SQL) ?: [];

        $cards = [];
        foreach (['users', 'trips', 'bookings', 'requests', 'messages', 'reviews'] as $key) {
            $cards[$key] = [
                'value' => (int) ($row[$key . '_value'] ?? 0),
                'prev' => (int) ($row[$key . '_prev'] ?? 0),
                'total' => (int) ($row[$key . '_total'] ?? 0),
            ];
        }

        return $cards;
    }

    /**
     * Ряды по дням для графиков. Считаем через generate_series, чтобы дни без
     * событий были нулями, а не пропусками — иначе график врёт наклоном.
     *
     * @return list<array{date: string, users: int, trips: int, bookings: int, messages: int}>
     */
    public function series(int $days): array
    {
        return array_map(static fn (array $r): array => [
            'date' => (new DateTimeImmutable((string) $r['day']))->format('Y-m-d'),
            'users' => (int) $r['users'],
            'trips' => (int) $r['trips'],
            'bookings' => (int) $r['bookings'],
            'messages' => (int) $r['messages'],
        ], $this->db->fetchAllAssociative(
            "SELECT d.day::date AS day,
                    (SELECT count(*) FROM users u WHERE u.created_at >= d.day AND u.created_at < d.day + interval '1 day') AS users,
                    (SELECT count(*) FROM trips t WHERE t.created_at >= d.day AND t.created_at < d.day + interval '1 day') AS trips,
                    (SELECT count(*) FROM bookings b WHERE b.created_at >= d.day AND b.created_at < d.day + interval '1 day') AS bookings,
                    (SELECT count(*) FROM messages m WHERE m.created_at >= d.day AND m.created_at < d.day + interval '1 day') AS messages
               FROM generate_series(date_trunc('day', now()) - make_interval(days => ? - 1), date_trunc('day', now()), interval '1 day') d(day)
              ORDER BY d.day",
            [$days],
        ));
    }

    /**
     * Воронка: поиск → открытая поездка → бронь → подтверждение. Первые два
     * шага — из журнала обращений, последние два — из таблиц: так видно, где
     * теряются люди, а не только сколько поездок состоялось.
     *
     * Начало периода — не раньше первой записи журнала: иначе брони считались
     * бы за две недели, а поиски за те дни, что журнал успел накопить, и
     * воронка расширялась бы книзу вместо того, чтобы сужаться.
     *
     * @return array{since: string, steps: list<array{step: string, count: int}>}
     */
    public function funnel(int $days): array
    {
        $since = (string) $this->db->fetchOne(
            'SELECT greatest(now() - make_interval(days => ?), coalesce((SELECT min(at) FROM logs), now()))',
            [$days],
        );
        $row = $this->db->fetchAssociative(
            "SELECT
                (SELECT count(*) FROM logs WHERE channel = 'http' AND path LIKE '/api/v1/search%' AND at >= :since) AS searches,
                (SELECT count(*) FROM logs WHERE channel = 'http' AND path ~ '^/api/v1/trips/[0-9a-f-]+$' AND method = 'GET' AND at >= :since) AS views,
                (SELECT count(*) FROM bookings WHERE created_at >= :since) AS bookings,
                (SELECT count(*) FROM bookings WHERE status IN ('confirmed', 'completed') AND created_at >= :since) AS confirmed",
            ['since' => $since],
        ) ?: [];

        return [
            'since' => (new DateTimeImmutable($since))->format(DATE_ATOM),
            'steps' => [
                ['step' => 'searches', 'count' => (int) ($row['searches'] ?? 0)],
                ['step' => 'views', 'count' => (int) ($row['views'] ?? 0)],
                ['step' => 'bookings', 'count' => (int) ($row['bookings'] ?? 0)],
                ['step' => 'confirmed', 'count' => (int) ($row['confirmed'] ?? 0)],
            ],
        ];
    }

    /** @return array<string, int> что происходит прямо сейчас */
    public function live(): array
    {
        $row = $this->db->fetchAssociative(
            "SELECT
                (SELECT count(*) FROM users WHERE last_seen_at > now() - interval '5 minutes') AS online,
                (SELECT count(*) FROM trips WHERE status = 'in_progress') AS in_progress,
                (SELECT count(*) FROM trips WHERE status = 'published' AND departure_at > now()) AS published,
                (SELECT count(*) FROM bookings WHERE status = 'pending') AS pending,
                (SELECT count(*) FROM ride_requests WHERE status = 'open') AS open_requests,
                (SELECT count(*) FROM sos_events WHERE created_at > now() - interval '24 hours') AS sos,
                (SELECT count(*) FROM users WHERE blocked_at IS NOT NULL) AS blocked",
        ) ?: [];

        return array_map(static fn (mixed $v): int => (int) $v, $row);
    }

    /** @return list<array{from: string, to: string, count: int}> */
    public function directions(): array
    {
        return array_map(static fn (array $r): array => [
            'from' => (string) $r['origin_label'],
            'to' => (string) $r['dest_label'],
            'count' => (int) $r['count'],
        ], $this->db->fetchAllAssociative(
            "SELECT origin_label, dest_label, count(*) AS count
               FROM trips WHERE created_at > now() - interval '30 days'
              GROUP BY origin_label, dest_label ORDER BY count DESC LIMIT 8",
        ));
    }

    /** @return array{trips: array<string, int>, bookings: array<string, int>} */
    public function statuses(): array
    {
        $group = function (string $table): array {
            $out = [];
            foreach ($this->db->fetchAllAssociative("SELECT status, count(*) AS count FROM {$table} GROUP BY status") as $row) {
                $out[(string) $row['status']] = (int) $row['count'];
            }

            return $out;
        };

        return ['trips' => $group('trips'), 'bookings' => $group('bookings')];
    }

    /**
     * Нагрузка и качество ответов за сутки: запросы по часам, доля ошибок и
     * время ответа. Всё из журнала — отдельного сборщика метрик здесь нет.
     *
     * @return array<string, mixed>
     */
    public function traffic(): array
    {
        // Часы строим рядом слева направо через generate_series: час без
        // запросов должен быть нулём, а не пропуском — иначе на графике
        // редкая нагрузка выглядит сплошной стеной.
        $hours = array_map(static fn (array $r): array => [
            'at' => (new DateTimeImmutable((string) $r['bucket']))->format(DATE_ATOM),
            'count' => (int) $r['count'],
            'errors' => (int) $r['errors'],
            'p95' => (int) $r['p95'],
        ], $this->db->fetchAllAssociative(
            "SELECT g.bucket,
                    count(l.id) AS count,
                    count(l.id) FILTER (WHERE l.status >= 500) AS errors,
                    coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY l.duration_ms), 0) AS p95
               FROM generate_series(
                        date_trunc('hour', now()) - interval '23 hours',
                        date_trunc('hour', now()),
                        interval '1 hour') g(bucket)
               LEFT JOIN logs l
                      ON l.channel = 'http'
                     AND l.at >= g.bucket AND l.at < g.bucket + interval '1 hour'
              GROUP BY g.bucket ORDER BY g.bucket",
        ));

        $slow = array_map(static fn (array $r): array => [
            'path' => (string) $r['path'],
            'count' => (int) $r['count'],
            'p95' => (int) $r['p95'],
        ], $this->db->fetchAllAssociative(
            "SELECT path, count(*) AS count, percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95
               FROM logs
              WHERE channel = 'http' AND at > now() - interval '24 hours' AND duration_ms IS NOT NULL
              GROUP BY path HAVING count(*) > 2 ORDER BY p95 DESC LIMIT 8",
        ));

        $errors = array_map(static fn (array $r): array => [
            'message' => (string) $r['message'],
            'count' => (int) $r['count'],
            'last' => (new DateTimeImmutable((string) $r['last']))->format(DATE_ATOM),
        ], $this->db->fetchAllAssociative(
            "SELECT message, count(*) AS count, max(at) AS last
               FROM logs WHERE level >= 400 AND at > now() - interval '24 hours'
              GROUP BY message ORDER BY count DESC LIMIT 8",
        ));

        return ['hours' => $hours, 'slow' => $slow, 'errors' => $errors];
    }
}
