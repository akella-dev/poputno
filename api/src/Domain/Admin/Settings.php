<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use App\Http\ApiException;
use Doctrine\DBAL\Connection;
use Predis\ClientInterface;
use Throwable;

/**
 * Настройки, которые раньше менялись только правкой кода или SQL по ssh:
 * уровень журнала, срок хранения, регистрация, режим обслуживания.
 *
 * Читаются на каждом запросе, поэтому лежат в Redis на несколько секунд — но
 * источник истины всё равно таблица: недоступный Redis откатывает на запрос к
 * базе, а не на значения по умолчанию.
 */
final class Settings
{
    /** Набор известных ключей: в базе может лежать только то, что описано здесь. */
    public const array SCHEMA = [
        'logs.level' => ['type' => 'level', 'default' => 200],
        'logs.retention_days' => ['type' => 'int', 'min' => 1, 'max' => 365, 'default' => 30],
        'signup.enabled' => ['type' => 'bool', 'default' => true],
        'maintenance.enabled' => ['type' => 'bool', 'default' => false],
        'maintenance.message' => ['type' => 'text', 'max' => 200, 'default' => ''],
    ];

    /** Уровни Monolog: ниже порога записи в базу не попадают. */
    public const array LEVELS = [100, 200, 250, 300, 400, 500, 550];

    private const string CACHE_KEY = 'settings:v1';
    private const int CACHE_TTL = 10;

    /** @var array<string, scalar>|null снимок на время одного запроса */
    private ?array $memo = null;

    public function __construct(private readonly Connection $db, private readonly ClientInterface $redis)
    {
    }

    /** @return array<string, scalar> */
    public function all(): array
    {
        if ($this->memo !== null) {
            return $this->memo;
        }
        try {
            $cached = $this->redis->get(self::CACHE_KEY);
            if (is_string($cached)) {
                $decoded = json_decode($cached, true);
                if (is_array($decoded)) {
                    /** @var array<string, scalar> $decoded */
                    return $this->memo = $decoded;
                }
            }
        } catch (Throwable) {
            // Redis не обязателен: настройки всегда есть в базе.
        }

        $values = $this->fromDatabase();
        try {
            $this->redis->setex(self::CACHE_KEY, self::CACHE_TTL, (string) json_encode($values));
        } catch (Throwable) {
            // Без кэша дороже, но верно.
        }

        return $this->memo = $values;
    }

    public function int(string $key): int
    {
        return (int) ($this->all()[$key] ?? self::SCHEMA[$key]['default'] ?? 0);
    }

    public function bool(string $key): bool
    {
        return (bool) ($this->all()[$key] ?? self::SCHEMA[$key]['default'] ?? false);
    }

    public function string(string $key): string
    {
        return (string) ($this->all()[$key] ?? self::SCHEMA[$key]['default'] ?? '');
    }

    /**
     * Запись с проверкой по схеме: значение приводится к типу ключа, чужие
     * ключи отвергаются — иначе админка стала бы способом положить сервис.
     */
    public function set(string $key, mixed $value, ?string $actorId = null): mixed
    {
        $rules = self::SCHEMA[$key] ?? throw ApiException::notFound('setting');
        $clean = self::cast($key, $rules, $value);
        $this->db->executeStatement(
            'INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, now(), ?)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = excluded.updated_by',
            [$key, (string) json_encode($clean), $actorId],
        );
        $this->forget();

        return $clean;
    }

    public function forget(): void
    {
        $this->memo = null;
        try {
            $this->redis->del([self::CACHE_KEY]);
        } catch (Throwable) {
            // Ключ протухнет сам через несколько секунд.
        }
    }

    /** @param array<string, mixed> $rules */
    private static function cast(string $key, array $rules, mixed $value): mixed
    {
        return match ($rules['type']) {
            'bool' => filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE)
                ?? throw self::bad($key),
            'int' => self::inRange($key, $value, (int) $rules['min'], (int) $rules['max']),
            'level' => in_array((int) $value, self::LEVELS, true) ? (int) $value : throw self::bad($key),
            'text' => is_string($value) && mb_strlen($value) <= (int) $rules['max']
                ? trim($value)
                : throw self::bad($key),
            default => throw self::bad($key),
        };
    }

    private static function inRange(string $key, mixed $value, int $min, int $max): int
    {
        $int = filter_var($value, FILTER_VALIDATE_INT);
        if ($int === false || $int < $min || $int > $max) {
            throw self::bad($key);
        }

        return $int;
    }

    private static function bad(string $key): ApiException
    {
        return new ApiException(422, 'validation_failed', 'error.bad_setting', [], ['key' => $key]);
    }

    /** @return array<string, scalar> */
    private function fromDatabase(): array
    {
        $values = [];
        foreach (self::SCHEMA as $key => $rules) {
            $values[$key] = $rules['default'];
        }
        foreach ($this->db->fetchAllAssociative('SELECT key, value FROM app_settings') as $row) {
            $key = (string) $row['key'];
            if (isset(self::SCHEMA[$key])) {
                $values[$key] = json_decode((string) $row['value'], true);
            }
        }

        /** @var array<string, scalar> $values */
        return $values;
    }
}
