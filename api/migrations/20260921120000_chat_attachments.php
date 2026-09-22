<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Вложения в переписке: фото места встречи и документы (билет, доверенность).
 * Метаданные файла — в jsonb рядом с сообщением: путь в томе media, имя, размер
 * и размеры картинки. Отдельная таблица не нужна — вложение принадлежит
 * ровно одному сообщению и всегда читается вместе с ним.
 *
 * Текст становится необязательным: у фото подпись бывает не нужна. Но пустых
 * сообщений не бывает — это проверяет ограничение.
 */
final class ChatAttachments extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE messages
                ADD COLUMN attachment jsonb,
                ALTER COLUMN body DROP NOT NULL,
                ADD CONSTRAINT messages_not_empty CHECK (body IS NOT NULL OR attachment IS NOT NULL);

            -- Счётчик непрочитанного висит в шапке на каждой странице, а
            -- непрочитанных всегда единицы на фоне всей переписки.
            CREATE INDEX messages_unread ON messages (trip_id, passenger_id) WHERE read_at IS NULL;
            SQL);
    }

    public function down(): void
    {
        $this->execute(<<<'SQL'
            DROP INDEX IF EXISTS messages_unread;
            DELETE FROM messages WHERE body IS NULL;
            ALTER TABLE messages
                DROP CONSTRAINT IF EXISTS messages_not_empty,
                DROP COLUMN IF EXISTS attachment,
                ALTER COLUMN body SET NOT NULL;
            SQL);
    }
}
