<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use App\Infrastructure\RequestContext;
use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;
use Throwable;

/**
 * Аудит: что сделал сотрудник, над кем и на каком основании.
 *
 * Пишется на каждое действие админки — включая просмотр личных данных, потому
 * что «кто смотрел» в споре важнее, чем «кто менял». Запись неизменяемая и
 * переживает срок хранения обычных логов.
 */
final readonly class Audit
{
    public function __construct(
        private Connection $db,
        private RequestContext $context,
        private LoggerInterface $logger,
    ) {
    }

    /** @param array<string, mixed> $details */
    public function record(
        string $actorId,
        string $action,
        ?string $subjectType = null,
        ?string $subjectId = null,
        array $details = [],
        ?string $reason = null,
    ): void {
        try {
            $this->db->executeStatement(
                'INSERT INTO audit_log (actor_id, action, subject_type, subject_id, reason, details, ip, request_id)
                 VALUES (?, ?, ?, ?, ?, ?::jsonb, ?::inet, ?)',
                [
                    $actorId,
                    $action,
                    $subjectType,
                    $subjectId,
                    $reason,
                    json_encode($details, JSON_UNESCAPED_UNICODE) ?: '{}',
                    $this->context->ip,
                    $this->context->requestId !== '' ? $this->context->requestId : null,
                ],
            );
        } catch (Throwable $e) {
            // Действие уже случилось: потерять след нельзя, но и упасть поздно.
            $this->logger->error('Аудит не записан', ['channel' => 'audit', 'action' => $action, 'error' => $e->getMessage()]);
        }

        $this->logger->notice('Действие в админке: ' . $action, [
            'channel' => 'audit',
            'action' => $action,
            'subject' => $subjectType !== null ? $subjectType . ':' . $subjectId : null,
            'reason' => $reason,
        ] + $details);
    }

    /**
     * @param array{actor?: string|null, action?: string|null, subject?: string|null, before?: int|null, limit?: int} $filters
     * @return array{items: list<array<string, mixed>>, next: int|null}
     */
    public function list(array $filters = []): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($filters['actor'])) {
            $where[] = 'a.actor_id = ?';
            $params[] = $filters['actor'];
        }
        if (!empty($filters['action'])) {
            $where[] = 'a.action LIKE ?';
            $params[] = $filters['action'] . '%';
        }
        if (!empty($filters['subject'])) {
            $where[] = 'a.subject_id = ?';
            $params[] = $filters['subject'];
        }
        if (!empty($filters['before'])) {
            $where[] = 'a.id < ?';
            $params[] = $filters['before'];
        }
        $limit = min(max((int) ($filters['limit'] ?? 50), 1), 200);
        $params[] = $limit + 1;

        $rows = $this->db->fetchAllAssociative(
            'SELECT a.id, a.at, a.action, a.subject_type, a.subject_id, a.reason, a.details, a.ip, a.request_id,
                    u.name AS actor_name, u.email AS actor_email, a.actor_id
               FROM audit_log a
               LEFT JOIN users u ON u.id = a.actor_id
              WHERE ' . implode(' AND ', $where) . '
              ORDER BY a.id DESC
              LIMIT ?',
            $params,
        );

        $next = null;
        if (count($rows) > $limit) {
            array_pop($rows);
            $next = (int) $rows[count($rows) - 1]['id'];
        }

        return [
            'items' => array_map(static fn (array $r): array => [
                'id' => (int) $r['id'],
                'at' => (new \DateTimeImmutable((string) $r['at']))->format(DATE_ATOM),
                'action' => $r['action'],
                'subject_type' => $r['subject_type'],
                'subject_id' => $r['subject_id'],
                'reason' => $r['reason'],
                'details' => json_decode((string) $r['details'], true) ?: new \stdClass(),
                'ip' => $r['ip'],
                'request_id' => $r['request_id'],
                'actor' => $r['actor_id'] === null ? null : [
                    'id' => $r['actor_id'],
                    'name' => $r['actor_name'],
                    'email' => $r['actor_email'],
                ],
            ], $rows),
            'next' => $next,
        ];
    }

    /** @return list<array{action: string, count: int}> самые частые действия за неделю */
    public function summary(): array
    {
        return array_map(static fn (array $r): array => [
            'action' => (string) $r['action'],
            'count' => (int) $r['count'],
        ], $this->db->fetchAllAssociative(
            "SELECT action, count(*) AS count FROM audit_log WHERE at > now() - interval '7 days'
              GROUP BY action ORDER BY count DESC LIMIT 8",
        ));
    }
}
