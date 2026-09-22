<?php

declare(strict_types=1);

namespace App\Http;

use App\Domain\Geo\Point;
use App\I18n\Message;
use DateTimeImmutable;
use DateTimeZone;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Типизированное чтение входа с накоплением ошибок по полям: каждый геттер
 * возвращает значение (или заглушку при ошибке), а `validate()` бросает 422 со
 * всеми ошибками разом — форма подсвечивает все поля, а не по одному.
 */
final class Input
{
    /** @var array<string, Message> */
    private array $errors = [];

    /** @param array<string, mixed> $data */
    public function __construct(private readonly array $data)
    {
    }

    public static function body(ServerRequestInterface $request): self
    {
        $data = $request->getParsedBody();

        return new self(is_array($data) ? $data : []);
    }

    public static function query(ServerRequestInterface $request): self
    {
        return new self($request->getQueryParams());
    }

    public function has(string $key): bool
    {
        return array_key_exists($key, $this->data) && $this->data[$key] !== null && $this->data[$key] !== '';
    }

    public function string(string $key, int $min = 1, int $max = 255): string
    {
        $value = $this->data[$key] ?? null;
        if (!is_string($value) || trim($value) === '') {
            if ($min > 0) {
                $this->errors[$key] = new Message('input.required');
            }

            return '';
        }
        $value = trim($value);
        $length = mb_strlen($value);
        if ($length < $min) {
            $this->errors[$key] = new Message('input.min_length', ['min' => $min]);
        } elseif ($length > $max) {
            $this->errors[$key] = new Message('input.max_length', ['max' => $max]);
        }

        return $value;
    }

    public function optionalString(string $key, int $max = 255): ?string
    {
        if (!$this->has($key)) {
            return null;
        }

        return $this->string($key, 0, $max);
    }

    public function email(string $key): string
    {
        $value = mb_strtolower($this->string($key, 3, 190));
        if ($value !== '' && filter_var($value, FILTER_VALIDATE_EMAIL) === false) {
            $this->errors[$key] = new Message('input.email');
        }

        return $value;
    }

    public function int(string $key, int $min, int $max, ?int $default = null): int
    {
        $value = $this->data[$key] ?? null;
        if ($value === null || $value === '') {
            if ($default === null) {
                $this->errors[$key] = new Message('input.required');

                return $min;
            }

            return $default;
        }
        $int = filter_var($value, FILTER_VALIDATE_INT);
        if ($int === false || $int < $min || $int > $max) {
            $this->errors[$key] = new Message('input.range', ['min' => $min, 'max' => $max]);

            return $min;
        }

        return $int;
    }

    public function float(string $key, float $min, float $max, ?float $default = null): float
    {
        $value = $this->data[$key] ?? null;
        if ($value === null || $value === '') {
            if ($default === null) {
                $this->errors[$key] = new Message('input.required');

                return $min;
            }

            return $default;
        }
        $float = filter_var($value, FILTER_VALIDATE_FLOAT);
        if ($float === false || $float < $min || $float > $max) {
            $this->errors[$key] = new Message('input.range', ['min' => $min, 'max' => $max]);

            return $min;
        }

        return $float;
    }

    public function bool(string $key, bool $default = false): bool
    {
        $value = $this->data[$key] ?? null;
        if ($value === null) {
            return $default;
        }

        return filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) ?? $default;
    }

    /**
     * @template T of string
     * @param list<T> $allowed
     * @return T
     */
    public function enum(string $key, array $allowed, ?string $default = null): string
    {
        $value = $this->data[$key] ?? $default;
        if (!is_string($value) || !in_array($value, $allowed, true)) {
            $this->errors[$key] = new Message('input.enum');

            return $allowed[0];
        }

        return $value;
    }

    /**
     * Точка как `{ "lat": …, "lon": … }` в теле или `"lat,lon"` в query.
     */
    public function point(string $key): Point
    {
        $value = $this->data[$key] ?? null;
        if (is_string($value) && str_contains($value, ',')) {
            [$lat, $lon] = array_map('trim', explode(',', $value, 2));
            $value = ['lat' => $lat, 'lon' => $lon];
        }
        if (!is_array($value) || !is_numeric($value['lat'] ?? null) || !is_numeric($value['lon'] ?? null)) {
            $this->errors[$key] = new Message('input.point');

            return new Point(0.0, 0.0);
        }
        $lat = (float) $value['lat'];
        $lon = (float) $value['lon'];
        if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            $this->errors[$key] = new Message('input.coordinates');

            return new Point(0.0, 0.0);
        }

        return new Point($lat, $lon);
    }

    public function datetime(string $key): DateTimeImmutable
    {
        $value = $this->data[$key] ?? null;
        $parsed = is_string($value) ? date_create_immutable($value) : false;
        if ($parsed === false) {
            $this->errors[$key] = new Message('input.datetime');

            return new DateTimeImmutable();
        }

        return $parsed;
    }

    /** Дата без времени — начало суток по Москве (весь регион сервиса в одном поясе). */
    public function date(string $key): DateTimeImmutable
    {
        $value = $this->data[$key] ?? null;
        $parsed = is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)
            ? DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('Europe/Moscow'))
            : false;
        if ($parsed === false) {
            $this->errors[$key] = new Message('input.date');

            return new DateTimeImmutable('today', new DateTimeZone('Europe/Moscow'));
        }

        return $parsed;
    }

    public function uuid(string $key): string
    {
        $value = $this->data[$key] ?? null;
        if (!is_string($value) || !self::isUuid($value)) {
            $this->errors[$key] = new Message('input.uuid');

            return '00000000-0000-0000-0000-000000000000';
        }

        return strtolower($value);
    }

    /** @return array<mixed> */
    public function array(string $key): array
    {
        $value = $this->data[$key] ?? [];

        return is_array($value) ? $value : [];
    }

    /** @param array<string, scalar|null> $params */
    public function fail(string $key, string $messageKey, array $params = []): void
    {
        $this->errors[$key] = new Message($messageKey, $params);
    }

    public function validate(): void
    {
        if ($this->errors !== []) {
            throw ApiException::validation($this->errors);
        }
    }

    public static function isUuid(string $value): bool
    {
        return (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $value);
    }
}
