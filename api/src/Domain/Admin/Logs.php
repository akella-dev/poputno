<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Generator;

/**
 * Поиск по журналу. Фильтры собираются в один запрос: интервал, уровень от,
 * канал, текст, человек, адрес, путь, код ответа, request-id.
 *
 * Листаем курсором по id, а не OFFSET: страница сотая открывается так же
 * быстро, как первая, и записи не разъезжаются, пока сыпется новое.
 */
final readonly class Logs
{
    public const array CHANNELS = ['http', 'app', 'auth', 'audit', 'worker', 'scheduler', 'security'];

    /** Уровни Monolog именами: в выгрузке число ничего не говорит человеку. */
    public const array LEVEL_NAMES = [
        100 => 'debug', 200 => 'info', 250 => 'notice', 300 => 'warning',
        400 => 'error', 500 => 'critical', 550 => 'alert', 600 => 'emergency',
    ];

    private const int MAX_EXPORT = 50000;

    public function __construct(private Connection $db)
    {
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{items: list<array<string, mixed>>, next: int|null, total: int}
     */
    public function search(array $filters): array
    {
        [$where, $params] = self::conditions($filters);
        $limit = min(max((int) ($filters['limit'] ?? 50), 1), 200);

        $rows = $this->db->fetchAllAssociative(
            'SELECT l.id, l.at, l.level, l.channel, l.message, l.request_id, l.user_id, l.ip,
                    l.method, l.path, l.status, l.duration_ms, l.context, u.name AS user_name
               FROM logs l
               LEFT JOIN users u ON u.id = l.user_id
              WHERE ' . implode(' AND ', $where) . '
              ORDER BY l.id DESC
              LIMIT ?',
            [...$params, $limit + 1],
        );

        $next = null;
        if (count($rows) > $limit) {
            array_pop($rows);
            $next = (int) $rows[count($rows) - 1]['id'];
        }

        // Счётчик приблизительный: на больших интервалах точный count(*) по
        // журналу стоит дороже, чем полезен, поэтому ограничиваем подсчёт.
        $total = (int) $this->db->fetchOne(
            'SELECT count(*) FROM (SELECT 1 FROM logs l WHERE ' . implode(' AND ', $where) . ' LIMIT 10000) t',
            $params,
        );

        return ['items' => array_map(self::row(...), $rows), 'next' => $next, 'total' => $total];
    }

    /**
     * Сводка по тем же фильтрам: сколько записей каждого уровня и канала и как
     * они распределены по времени. Рисуется над списком — видно всплеск, не
     * листая.
     *
     * @param array<string, mixed> $filters
     * @return array{levels: array<int, int>, channels: array<string, int>, series: list<array{at: string, count: int, errors: int}>}
     */
    public function facets(array $filters): array
    {
        [$where, $params] = self::conditions($filters);
        $sql = ' FROM logs l WHERE ' . implode(' AND ', $where);

        $levels = [];
        foreach ($this->db->fetchAllAssociative('SELECT level, count(*) AS count' . $sql . ' GROUP BY level', $params) as $row) {
            $levels[(int) $row['level']] = (int) $row['count'];
        }
        $channels = [];
        foreach ($this->db->fetchAllAssociative('SELECT channel, count(*) AS count' . $sql . ' GROUP BY channel ORDER BY count DESC', $params) as $row) {
            $channels[(string) $row['channel']] = (int) $row['count'];
        }

        // Шаг гистограммы подбираем под интервал: сутки — по часам, неделя — по шесть.
        // Пустые корзины тоже нужны: провал в нагрузке виден только тогда,
        // когда между столбиками есть дырка, а не сомкнутый ряд.
        $bucket = self::bucket($filters);
        $series = array_map(static fn (array $r): array => [
            'at' => (new DateTimeImmutable((string) $r['bucket']))->format(DATE_ATOM),
            'count' => (int) $r['count'],
            'errors' => (int) $r['errors'],
        ], $this->db->fetchAllAssociative(
            'SELECT g.bucket,
                    count(l.id) AS count,
                    count(l.id) FILTER (WHERE l.level >= 400) AS errors
               FROM generate_series(
                        date_bin(?::interval, ?::timestamptz, timestamptz \'2000-01-01\'),
                        ?::timestamptz,
                        ?::interval) g(bucket)
               LEFT JOIN logs l
                      ON ' . implode(' AND ', $where) . '
                     AND l.at >= g.bucket AND l.at < g.bucket + ?::interval
              GROUP BY g.bucket ORDER BY g.bucket',
            [$bucket, $params[0], $params[1], $bucket, ...$params, $bucket],
        ));

        return ['levels' => $levels, 'channels' => $channels, 'series' => $series];
    }

    /**
     * Вся цепочка одного запроса: api, воркер и всё, что он за собой потянул.
     *
     * @return list<array<string, mixed>>
     */
    public function trace(string $requestId): array
    {
        return array_map(self::row(...), $this->db->fetchAllAssociative(
            'SELECT l.id, l.at, l.level, l.channel, l.message, l.request_id, l.user_id, l.ip,
                    l.method, l.path, l.status, l.duration_ms, l.context, u.name AS user_name
               FROM logs l LEFT JOIN users u ON u.id = l.user_id
              WHERE l.request_id = ? ORDER BY l.id LIMIT 500',
            [$requestId],
        ));
    }

    /**
     * Выгрузка отфильтрованного журнала строками CSV — для передачи «как есть».
     *
     * @param array<string, mixed> $filters
     * @return Generator<int, string>
     */
    public function export(array $filters): Generator
    {
        [$where, $params] = self::conditions($filters);
        yield self::csv(['at', 'level', 'channel', 'message', 'request_id', 'user_id', 'ip', 'method', 'path', 'status', 'duration_ms', 'context']);

        $result = $this->db->executeQuery(
            'SELECT at, level, channel, message, request_id, user_id, ip, method, path, status, duration_ms, context
               FROM logs l WHERE ' . implode(' AND ', $where) . ' ORDER BY id DESC LIMIT ' . self::MAX_EXPORT,
            $params,
        );
        while (($row = $result->fetchAssociative()) !== false) {
            yield self::csv([
                (new DateTimeImmutable((string) $row['at']))->format(DATE_ATOM),
                self::LEVEL_NAMES[(int) $row['level']] ?? (string) $row['level'],
                (string) $row['channel'],
                (string) $row['message'],
                (string) ($row['request_id'] ?? ''),
                (string) ($row['user_id'] ?? ''),
                (string) ($row['ip'] ?? ''),
                (string) ($row['method'] ?? ''),
                (string) ($row['path'] ?? ''),
                (string) ($row['status'] ?? ''),
                (string) ($row['duration_ms'] ?? ''),
                (string) $row['context'],
            ]);
        }
    }

    /**
     * Сколько записей и за какой срок — для страницы обслуживания.
     *
     * @return array{rows: int, oldest: string|null, size: string, day: int, errors_day: int}
     */
    public function volume(): array
    {
        $row = $this->db->fetchAssociative(
            "SELECT count(*) AS rows,
                    min(at) AS oldest,
                    pg_size_pretty(pg_total_relation_size('logs')) AS size,
                    count(*) FILTER (WHERE at > now() - interval '24 hours') AS day,
                    count(*) FILTER (WHERE level >= 400 AND at > now() - interval '24 hours') AS errors_day
               FROM logs",
        ) ?: [];

        return [
            'rows' => (int) ($row['rows'] ?? 0),
            'oldest' => isset($row['oldest']) ? (new DateTimeImmutable((string) $row['oldest']))->format(DATE_ATOM) : null,
            'size' => (string) ($row['size'] ?? '0'),
            'day' => (int) ($row['day'] ?? 0),
            'errors_day' => (int) ($row['errors_day'] ?? 0),
        ];
    }

    /** Чистка по сроку хранения; возвращает, сколько строк удалено. */
    public function prune(int $days): int
    {
        return (int) $this->db->executeStatement(
            'DELETE FROM logs WHERE at < now() - make_interval(days => ?)',
            [$days],
        );
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{0: list<string>, 1: list<mixed>}
     */
    private static function conditions(array $filters): array
    {
        $where = ['l.at >= ?', 'l.at <= ?'];
        $params = [self::time($filters['from'] ?? null, '-24 hours'), self::time($filters['to'] ?? null, 'now')];

        if (!empty($filters['level'])) {
            $where[] = 'l.level >= ?';
            $params[] = (int) $filters['level'];
        }
        if (!empty($filters['channel'])) {
            $where[] = 'l.channel = ?';
            $params[] = (string) $filters['channel'];
        }
        if (!empty($filters['q'])) {
            // Подстрока по сообщению и по пути: индекс trigram покрывает оба.
            $where[] = '(l.message ILIKE ? OR l.path ILIKE ?)';
            $like = '%' . str_replace(['%', '_'], ['\%', '\_'], (string) $filters['q']) . '%';
            $params[] = $like;
            $params[] = $like;
        }
        if (!empty($filters['user'])) {
            $where[] = 'l.user_id = ?';
            $params[] = (string) $filters['user'];
        }
        if (!empty($filters['request'])) {
            $where[] = 'l.request_id = ?';
            $params[] = (string) $filters['request'];
        }
        if (!empty($filters['ip'])) {
            $where[] = 'l.ip = ?::inet';
            $params[] = (string) $filters['ip'];
        }
        if (!empty($filters['status'])) {
            // «4» — все ответы 4xx, «404» — только они.
            $status = (string) $filters['status'];
            if (strlen($status) === 1) {
                $where[] = 'l.status BETWEEN ? AND ?';
                $params[] = (int) $status * 100;
                $params[] = (int) $status * 100 + 99;
            } else {
                $where[] = 'l.status = ?';
                $params[] = (int) $status;
            }
        }
        if (!empty($filters['before'])) {
            $where[] = 'l.id < ?';
            $params[] = (int) $filters['before'];
        }
        if (!empty($filters['after'])) {
            $where[] = 'l.id > ?';
            $params[] = (int) $filters['after'];
        }

        return [$where, $params];
    }

    /** @param array<string, mixed> $filters */
    private static function bucket(array $filters): string
    {
        $from = strtotime(self::time($filters['from'] ?? null, '-24 hours')) ?: time();
        $to = strtotime(self::time($filters['to'] ?? null, 'now')) ?: time();
        $hours = max(1, (int) round(($to - $from) / 3600));

        return match (true) {
            $hours <= 2 => '1 minute',
            $hours <= 12 => '10 minutes',
            $hours <= 48 => '1 hour',
            $hours <= 24 * 14 => '6 hours',
            default => '1 day',
        };
    }

    private static function time(mixed $value, string $fallback): string
    {
        $time = is_string($value) && $value !== '' ? strtotime($value) : false;

        return date(DATE_ATOM, $time !== false ? $time : (strtotime($fallback) ?: time()));
    }

    /** @param list<string> $values */
    private static function csv(array $values): string
    {
        return implode(',', array_map(
            static fn (string $v): string => '"' . str_replace('"', '""', str_replace(["\r", "\n"], ' ', $v)) . '"',
            $values,
        )) . "\n";
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function row(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'at' => (new DateTimeImmutable((string) $row['at']))->format('Y-m-d\TH:i:s.vP'),
            'level' => (int) $row['level'],
            'level_name' => self::LEVEL_NAMES[(int) $row['level']] ?? 'info',
            'channel' => (string) $row['channel'],
            'message' => (string) $row['message'],
            'request_id' => $row['request_id'],
            'user' => $row['user_id'] === null ? null : ['id' => $row['user_id'], 'name' => $row['user_name']],
            'ip' => $row['ip'],
            'method' => $row['method'],
            'path' => $row['path'],
            'status' => $row['status'] === null ? null : (int) $row['status'],
            'duration_ms' => $row['duration_ms'] === null ? null : (int) $row['duration_ms'],
            'context' => json_decode((string) $row['context'], true) ?: new \stdClass(),
        ];
    }
}
