<?php

declare(strict_types=1);

namespace App\Domain\Admin;

/**
 * Одноразовые коды из приложения-аутентификатора (RFC 6238, HMAC-SHA1, 30 с,
 * 6 цифр) — второй фактор для сотрудников. Пароль могут подобрать, украсть
 * или подсмотреть; код живёт полминуты и не уезжает по сети.
 *
 * Своя реализация вместо пакета: тридцать строк против ещё одной зависимости
 * в цепочке поставки, а проверять её всё равно пришлось бы.
 */
final class Totp
{
    private const string ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    private const int PERIOD = 30;
    private const int DIGITS = 6;
    /** Соседние окна: часы на телефоне и сервере расходятся на секунды. */
    private const int DRIFT = 1;

    /** 160 бит случайности в base32 — ровно 32 символа, как ждут аутентификаторы. */
    public static function secret(): string
    {
        $bits = '';
        foreach (str_split(random_bytes(20)) as $byte) {
            $bits .= str_pad(decbin(ord($byte)), 8, '0', STR_PAD_LEFT);
        }
        $secret = '';
        foreach (str_split($bits, 5) as $chunk) {
            $secret .= self::ALPHABET[(int) bindec($chunk)];
        }

        return $secret;
    }

    public static function verify(string $secret, string $code, ?int $now = null): bool
    {
        $code = preg_replace('/\s+/', '', $code) ?? '';
        if (preg_match('/^\d{' . self::DIGITS . '}$/', $code) !== 1) {
            return false;
        }
        $counter = intdiv($now ?? time(), self::PERIOD);
        for ($shift = -self::DRIFT; $shift <= self::DRIFT; $shift++) {
            // hash_equals, а не ==: время сравнения не должно выдавать префикс.
            if (hash_equals(self::at($secret, $counter + $shift), $code)) {
                return true;
            }
        }

        return false;
    }

    public static function at(string $secret, int $counter): string
    {
        $key = self::decode($secret);
        $hash = hash_hmac('sha1', pack('J', $counter), $key, true);
        $offset = ord($hash[19]) & 0xF;
        $number = ((ord($hash[$offset]) & 0x7F) << 24)
            | (ord($hash[$offset + 1]) << 16)
            | (ord($hash[$offset + 2]) << 8)
            | ord($hash[$offset + 3]);

        return str_pad((string) ($number % 10 ** self::DIGITS), self::DIGITS, '0', STR_PAD_LEFT);
    }

    /** Ссылка для аутентификатора: её показывает админка при подключении. */
    public static function uri(string $secret, string $account, string $issuer): string
    {
        return sprintf(
            'otpauth://totp/%s:%s?secret=%s&issuer=%s&digits=%d&period=%d',
            rawurlencode($issuer),
            rawurlencode($account),
            $secret,
            rawurlencode($issuer),
            self::DIGITS,
            self::PERIOD,
        );
    }

    /** Секунд до смены кода: интерфейс показывает, сколько ждать. */
    public static function secondsLeft(?int $now = null): int
    {
        return self::PERIOD - ($now ?? time()) % self::PERIOD;
    }

    private static function decode(string $base32): string
    {
        $bits = '';
        foreach (str_split(strtoupper(rtrim($base32, '='))) as $char) {
            $index = strpos(self::ALPHABET, $char);
            if ($index === false) {
                continue;
            }
            $bits .= str_pad(decbin($index), 5, '0', STR_PAD_LEFT);
        }
        $key = '';
        foreach (str_split($bits, 8) as $byte) {
            if (strlen($byte) === 8) {
                $key .= chr((int) bindec($byte));
            }
        }

        return $key;
    }
}
