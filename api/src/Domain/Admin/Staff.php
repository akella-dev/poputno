<?php

declare(strict_types=1);

namespace App\Domain\Admin;

use App\Http\ApiException;
use Doctrine\DBAL\Connection;
use Predis\ClientInterface;
use Throwable;

/**
 * Сотрудники и доступ в админку.
 *
 * Роли две: `support` смотрит (сводка, журналы, карточки людей), `admin` ещё и
 * меняет — роли, блокировки, настройки, рассылку. Обычная сессия в админку не
 * пускает: нужен отдельный «замок», который открывается кодом из
 * аутентификатора и сам закрывается через 15 минут без действий. Украденная
 * cookie без телефона сотрудника в админку не заходит.
 *
 * Исключение — флаг `ADMIN_2FA_OPTIONAL`: он разрешает открыть замок без кода
 * (на защите или чужом компьютере аутентификатор бывает негде взять). Это
 * ослабление, поэтому по умолчанию выключено, а каждый такой вход попадает в
 * аудит и в журнал безопасности.
 */
final readonly class Staff
{
    public const string ADMIN = 'admin';
    public const string SUPPORT = 'support';
    public const array ROLES = ['user', self::SUPPORT, self::ADMIN];

    /** Простой без действий, после которого админка снова спросит код. */
    private const int UNLOCK_TTL = 900;

    public function __construct(
        private Connection $db,
        private ClientInterface $redis,
        /** Разрешено ли входить без аутентификатора — флаг окружения. */
        private bool $totpOptional = false,
    ) {
    }

    public function totpOptional(): bool
    {
        return $this->totpOptional;
    }

    /** @return array{id: string, name: string, email: string, role: string, totp: bool}|null */
    public function member(string $userId): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT id, name, email, role, totp_secret FROM users WHERE id = ? AND blocked_at IS NULL',
            [$userId],
        );
        if ($row === false || $row['role'] === 'user') {
            return null;
        }

        return [
            'id' => (string) $row['id'],
            'name' => (string) $row['name'],
            'email' => (string) $row['email'],
            'role' => (string) $row['role'],
            'totp' => $row['totp_secret'] !== null,
        ];
    }

    /**
     * Сотрудник с открытым замком; иначе — говорящий отказ, по которому
     * интерфейс покажет окно ввода кода, а не «доступ запрещён».
     *
     * @return array{id: string, name: string, email: string, role: string, totp: bool}
     */
    public function session(string $userId, string $token): array
    {
        $member = $this->member($userId) ?? throw ApiException::forbidden('error.not_staff');
        // Без аутентификатора пускаем, только если стенд это разрешает: замок
        // всё равно остаётся, но открывается без кода.
        if (!$member['totp'] && !$this->totpOptional) {
            throw new ApiException(403, 'admin_setup_required', 'error.admin_setup_required');
        }
        if ($this->unlocked($token) === null) {
            throw new ApiException(403, 'admin_locked', 'error.admin_locked');
        }

        return $member;
    }

    /** Действие, меняющее данные: только для роли admin. */
    public function requireAdmin(string $role): void
    {
        if ($role !== self::ADMIN) {
            throw ApiException::forbidden('error.admin_only');
        }
    }

    public function unlock(string $token, string $role): void
    {
        $this->redis->setex(self::key($token), self::UNLOCK_TTL, $role);
    }

    /** Скользящий срок: пока сотрудник работает, замок не закрывается. */
    public function unlocked(string $token): ?string
    {
        try {
            $role = $this->redis->get(self::key($token));
        } catch (Throwable) {
            return null;
        }
        if (!is_string($role)) {
            return null;
        }
        $this->redis->expire(self::key($token), self::UNLOCK_TTL);

        return $role;
    }

    public function lock(string $token): void
    {
        try {
            $this->redis->del([self::key($token)]);
        } catch (Throwable) {
            // Замок всё равно закроется по сроку.
        }
    }

    public function secret(string $userId): ?string
    {
        $secret = $this->db->fetchOne('SELECT totp_secret FROM users WHERE id = ?', [$userId]);

        return is_string($secret) ? $secret : null;
    }

    public function setSecret(string $userId, ?string $secret): void
    {
        $this->db->executeStatement('UPDATE users SET totp_secret = ? WHERE id = ?', [$secret, $userId]);
    }

    private static function key(string $token): string
    {
        return 'adm:' . hash('sha256', $token);
    }
}
