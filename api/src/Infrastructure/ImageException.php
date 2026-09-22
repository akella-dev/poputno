<?php

declare(strict_types=1);

namespace App\Infrastructure;

use RuntimeException;

/** Картинку не приняли: `$reason` — `bad_type` или `bad_size`; текст подбирает вызывающий. */
final class ImageException extends RuntimeException
{
    public function __construct(public readonly string $reason)
    {
        parent::__construct($reason);
    }
}
