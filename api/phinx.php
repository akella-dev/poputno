<?php

declare(strict_types=1);

// Phinx берёт настройки базы оттуда же, откуда приложение, — из окружения.
/** @var array<string, array<string, mixed>> $settings */
$settings = require __DIR__ . '/config/settings.php';

return [
    'paths' => [
        'migrations' => __DIR__ . '/migrations',
    ],
    'environments' => [
        'default_migration_table' => 'phinxlog',
        'default_environment' => 'main',
        'main' => [
            'adapter' => 'pgsql',
            'host' => $settings['db']['host'],
            'name' => $settings['db']['name'],
            'user' => $settings['db']['user'],
            'pass' => $settings['db']['password'],
            'port' => $settings['db']['port'],
            'charset' => 'utf8',
        ],
    ],
];
