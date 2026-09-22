<?php

declare(strict_types=1);

namespace App\Infrastructure;

use App\Domain\Admin\Settings;
use Doctrine\DBAL\Connection;
use Monolog\Handler\AbstractProcessingHandler;
use Monolog\Level;
use Monolog\LogRecord;
use Throwable;

/**
 * Журнал в Postgres рядом с логом в stderr: по нему ищет админка. Часть полей
 * (кто, откуда, какой запрос) раскладывается в колонки — по ним строятся
 * индексы и фильтры, остальное остаётся в jsonb.
 *
 * Порог берётся из настроек и меняется из админки без перезапуска: включить
 * debug на десять минут можно, не заходя на сервер.
 *
 * Запись в журнал никогда не роняет запрос: ошибка базы здесь молча гасится,
 * копия строки всё равно ушла в stderr контейнера.
 */
final class DatabaseHandler extends AbstractProcessingHandler
{
    /** Поля контекста, у которых в таблице своя колонка. */
    private const array COLUMNS = ['user_id', 'ip', 'method', 'path', 'status', 'duration_ms', 'channel'];

    private bool $broken = false;

    public function __construct(
        private readonly Connection $db,
        private readonly RequestContext $context,
        private readonly Settings $settings,
    ) {
        parent::__construct(Level::Debug, false);
    }

    public function isHandling(LogRecord $record): bool
    {
        return !$this->broken && $record->level->value >= $this->threshold();
    }

    protected function write(LogRecord $record): void
    {
        $context = $record->context;
        // Имя логгера («poputno-api», «poputno-cli») каналом не является:
        // без явного канала запись идёт в общий «app».
        $channel = self::text($context['channel'] ?? null)
            ?? (str_starts_with($record->channel, 'poputno-') ? 'app' : $record->channel);
        foreach (self::COLUMNS as $column) {
            unset($context[$column]);
        }

        try {
            $this->db->executeStatement(
                'INSERT INTO logs (at, level, channel, message, request_id, user_id, ip, method, path, status, duration_ms, context)
                 VALUES (?, ?, ?, ?, ?, ?, ?::inet, ?, ?, ?, ?, ?::jsonb)',
                [
                    $record->datetime->format('Y-m-d H:i:s.uP'),
                    $record->level->value,
                    $channel,
                    self::shorten($record->message),
                    $this->context->requestId !== '' ? $this->context->requestId : null,
                    self::uuid($record->context['user_id'] ?? $this->context->userId),
                    self::text($record->context['ip'] ?? $this->context->ip),
                    self::text($record->context['method'] ?? $this->context->method),
                    self::text($record->context['path'] ?? $this->context->path),
                    self::number($record->context['status'] ?? null),
                    self::number($record->context['duration_ms'] ?? null),
                    json_encode(self::plain($context), JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?: '{}',
                ],
            );
        } catch (Throwable) {
            // Одна поломка базы не должна превратить каждый лог в исключение.
            $this->broken = true;
        }
    }

    private function threshold(): int
    {
        try {
            return $this->settings->int('logs.level');
        } catch (Throwable) {
            return Level::Notice->value;
        }
    }

    /** Контекст может содержать объекты и исключения — в базу уходит простое. */
    private static function plain(mixed $value, int $depth = 0): mixed
    {
        if ($value instanceof Throwable) {
            return ['class' => $value::class, 'message' => $value->getMessage(), 'at' => $value->getFile() . ':' . $value->getLine()];
        }
        if (is_array($value)) {
            if ($depth > 4) {
                return '…';
            }

            return array_map(static fn (mixed $item): mixed => self::plain($item, $depth + 1), $value);
        }
        if (is_object($value)) {
            return method_exists($value, '__toString') ? (string) $value : $value::class;
        }
        if (is_string($value)) {
            return self::shorten($value, 2000);
        }

        return $value;
    }

    private static function shorten(string $value, int $max = 500): string
    {
        return mb_strlen($value) > $max ? mb_substr($value, 0, $max) . '…' : $value;
    }

    private static function text(mixed $value): ?string
    {
        return is_string($value) && $value !== '' ? self::shorten($value, 300) : null;
    }

    private static function number(mixed $value): ?int
    {
        return is_int($value) || (is_string($value) && ctype_digit($value)) ? (int) $value : null;
    }

    private static function uuid(mixed $value): ?string
    {
        return is_string($value) && preg_match('/^[0-9a-f-]{36}$/i', $value) === 1 ? $value : null;
    }
}
