<?php

declare(strict_types=1);

/**
 * Настройки приложения. Единственный источник значений — переменные
 * окружения; их раздаёт docker compose из `.env` в корне проекта.
 *
 * Значений «по умолчанию» здесь намеренно нет: молча уехать на чужую базу
 * или на дефолтный пароль хуже, чем не запуститься с понятным сообщением.
 * Исключение — выключатели, у которых безопасное состояние очевидно.
 */

$env = static function (string $key, ?string $default = null): string {
    $value = $_ENV[$key] ?? getenv($key);
    if (!is_string($value) || $value === '') {
        return $default ?? throw new RuntimeException(
            "Не задана переменная окружения {$key}. Скопируйте .env.example в .env — там все настройки стенда.",
        );
    }

    return $value;
};

$flag = static fn (string $key, bool $default): bool => filter_var(
    $env($key, $default ? 'true' : 'false'),
    FILTER_VALIDATE_BOOL,
);

return [
    'app' => [
        'env' => $env('APP_ENV'),
        // Публичный адрес сайта: с ним сверяется Origin мутаций и строятся ссылки в письмах.
        'url' => rtrim($env('APP_URL'), '/'),
    ],
    'db' => [
        'host' => $env('DB_HOST'),
        'port' => (int) $env('DB_PORT'),
        'name' => $env('DB_NAME'),
        'user' => $env('DB_USER'),
        'password' => $env('DB_PASSWORD'),
    ],
    'redis' => [
        'url' => $env('REDIS_URL'),
    ],
    'rabbitmq' => [
        'url' => $env('RABBITMQ_URL'),
    ],
    'realtime' => [
        'url' => rtrim($env('REALTIME_URL'), '/'),
    ],
    'valhalla' => [
        'url' => rtrim($env('VALHALLA_URL'), '/'),
    ],
    'photon' => [
        'url' => rtrim($env('PHOTON_URL'), '/'),
    ],
    'open_meteo' => [
        'url' => rtrim($env('OPEN_METEO_URL'), '/'),
    ],
    'mail' => [
        'host' => $env('SMTP_HOST'),
        'port' => (int) $env('SMTP_PORT'),
        'from' => $env('MAIL_FROM'),
    ],
    'media' => [
        // Том с фотографиями профиля и вложениями переписки.
        'dir' => rtrim($env('MEDIA_DIR'), '/'),
    ],
    'session' => [
        'ttl' => (int) $env('SESSION_TTL_DAYS') * 86400,
    ],
    'auth' => [
        // Защита от подбора пароля: промахов на аккаунт, с одного IP и окно.
        'login_fails' => (int) $env('AUTH_LOGIN_FAILS'),
        'login_ip_fails' => (int) $env('AUTH_LOGIN_IP_FAILS'),
        'login_window' => (int) $env('AUTH_LOGIN_WINDOW_MIN') * 60,
    ],
    'admin' => [
        // Пропуск второго фактора: безопасное состояние — «нельзя», поэтому
        // отсутствие переменной равносильно запрету.
        'totp_optional' => $flag('ADMIN_2FA_OPTIONAL', false),
    ],
];
