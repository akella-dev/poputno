<?php

declare(strict_types=1);

namespace App\Http;

use App\I18n\Message;
use RuntimeException;

/**
 * Ошибка, которую клиент получит как `{ error: { code, message, fields } }`.
 * Код стабилен и машиночитаем — по нему фронт выбирает поведение. Текст
 * хранится ключом перевода (`lang/*.php`) и переводится при ответе на языке
 * запроса; в логах остаётся ключ.
 */
final class ApiException extends RuntimeException
{
    /**
     * @param array<string, Message> $fields ошибки по полям формы
     * @param array<string, scalar|null> $params параметры текста
     * @param array<string, string> $headers заголовки ответа (например, `Retry-After`)
     */
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $messageKey,
        public readonly array $fields = [],
        public readonly array $params = [],
        public readonly array $headers = [],
    ) {
        parent::__construct($messageKey);
    }

    /** @param array<string, Message> $fields */
    public static function validation(array $fields): self
    {
        return new self(422, 'validation_failed', 'error.validation_failed', $fields);
    }

    public static function unauthorized(): self
    {
        return new self(401, 'unauthorized', 'error.unauthorized');
    }

    public static function forbidden(string $messageKey = 'error.forbidden'): self
    {
        return new self(403, 'forbidden', $messageKey);
    }

    /** `$what` — сущность: trip, booking, user…; текст — `error.not_found.{$what}`. */
    public static function notFound(string $what = 'object'): self
    {
        return new self(404, 'not_found', 'error.not_found.' . $what);
    }

    /**
     * Конфликт состояния; текст по умолчанию — `error.{$code}`.
     *
     * @param array<string, scalar|null> $params
     */
    public static function conflict(string $code, array $params = []): self
    {
        return new self(409, $code, 'error.' . $code, [], $params);
    }
}
