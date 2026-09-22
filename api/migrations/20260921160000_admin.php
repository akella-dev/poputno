<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Админка: роли сотрудников, второй фактор, журнал событий и аудит действий.
 *
 * Логи живут в Postgres, а не только в stderr контейнера: по ним нужно искать
 * (по человеку, запросу, уровню, тексту), показывать их в интерфейсе и отдавать
 * готовый отчёт. Объём ограничен сроком хранения — чистит планировщик.
 */
final class Admin extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE users
                -- support видит и помогает, admin ещё и управляет.
                ADD COLUMN role text NOT NULL DEFAULT 'user'
                    CHECK (role IN ('user', 'support', 'admin')),
                ADD COLUMN blocked_at timestamptz,
                ADD COLUMN blocked_reason text,
                -- Второй фактор обязателен сотрудникам: пароль могут подобрать.
                ADD COLUMN totp_secret text,
                ADD COLUMN last_seen_at timestamptz;

            CREATE INDEX users_staff ON users (role) WHERE role <> 'user';
            CREATE INDEX users_seen ON users (last_seen_at DESC NULLS LAST);

            -- Журнал событий всех уровней: http-запросы, домен, воркеры, безопасность.
            CREATE TABLE logs (
                id bigserial PRIMARY KEY,
                at timestamptz NOT NULL DEFAULT now(),
                -- Уровень Monolog/PSR: 100 debug … 600 emergency.
                level smallint NOT NULL,
                channel text NOT NULL,
                message text NOT NULL,
                -- Сквозной идентификатор запроса: собирает цепочку api → worker.
                request_id text,
                user_id uuid REFERENCES users ON DELETE SET NULL,
                ip inet,
                method text,
                path text,
                status smallint,
                duration_ms integer,
                context jsonb NOT NULL DEFAULT '{}'
            );
            -- Лента всегда идёт от свежих, поэтому ключ сортировки — составной.
            CREATE INDEX logs_at ON logs (at DESC, id DESC);
            CREATE INDEX logs_level ON logs (level, at DESC) WHERE level >= 300;
            CREATE INDEX logs_request ON logs (request_id) WHERE request_id IS NOT NULL;
            CREATE INDEX logs_user ON logs (user_id, at DESC) WHERE user_id IS NOT NULL;
            CREATE INDEX logs_channel ON logs (channel, at DESC);
            -- Поиск по тексту сообщения подстрокой, без FTS-словарей.
            CREATE INDEX logs_message_trgm ON logs USING gin (message gin_trgm_ops);

            -- Аудит: кто из сотрудников что сделал и зачем. Отдельно от логов —
            -- эту таблицу не чистит срок хранения и не заливает поток запросов.
            CREATE TABLE audit_log (
                id bigserial PRIMARY KEY,
                at timestamptz NOT NULL DEFAULT now(),
                actor_id uuid REFERENCES users ON DELETE SET NULL,
                action text NOT NULL,
                subject_type text,
                subject_id text,
                -- Основание: обязательно там, где смотрят личные данные.
                reason text,
                details jsonb NOT NULL DEFAULT '{}',
                ip inet,
                request_id text
            );
            CREATE INDEX audit_at ON audit_log (at DESC, id DESC);
            CREATE INDEX audit_actor ON audit_log (actor_id, at DESC);
            CREATE INDEX audit_subject ON audit_log (subject_type, subject_id, at DESC);

            -- Настройки, которые раньше правились только SQL по ssh.
            CREATE TABLE app_settings (
                key text PRIMARY KEY,
                value jsonb NOT NULL,
                updated_at timestamptz NOT NULL DEFAULT now(),
                updated_by uuid REFERENCES users ON DELETE SET NULL
            );

            INSERT INTO app_settings (key, value) VALUES
                ('logs.level', '200'),
                ('logs.retention_days', '30'),
                ('signup.enabled', 'true'),
                ('maintenance.enabled', 'false'),
                ('maintenance.message', '""');
            SQL);
    }

    public function down(): void
    {
        $this->execute(<<<'SQL'
            DROP TABLE IF EXISTS app_settings, audit_log, logs;
            DROP INDEX IF EXISTS users_staff, users_seen;
            ALTER TABLE users
                DROP COLUMN IF EXISTS role,
                DROP COLUMN IF EXISTS blocked_at,
                DROP COLUMN IF EXISTS blocked_reason,
                DROP COLUMN IF EXISTS totp_secret,
                DROP COLUMN IF EXISTS last_seen_at;
            SQL);
    }
}
