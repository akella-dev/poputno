<?php

declare(strict_types=1);

namespace App\Infrastructure;

/**
 * Изменяемый контекст одного запроса или задания: request-id, кто и откуда.
 * Отсюда журнал берёт поля, которые иначе пришлось бы таскать через все слои.
 */
final class RequestContext
{
    public string $requestId = '';
    public ?string $userId = null;
    public ?string $ip = null;
    public ?string $method = null;
    public ?string $path = null;
}
