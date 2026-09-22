<?php

declare(strict_types=1);

namespace App\I18n;

use JsonSerializable;

/**
 * Текст, который переведут позже — там, где известен язык получателя: ошибка
 * API переводится при ответе, уведомление — при показе.
 */
final readonly class Message implements JsonSerializable
{
    /** @param array<string, scalar|null> $params */
    public function __construct(public string $key, public array $params = [])
    {
    }

    /** @return array{key: string, params: array<string, scalar|null>} */
    public function jsonSerialize(): array
    {
        return ['key' => $this->key, 'params' => $this->params];
    }
}
