<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Два языка — русский и английский:
 *  - английские названия мест и регионов (OSM `name:en`, иначе транслитерация);
 *  - язык пользователя — на нём приходят уведомления и письма;
 *  - уведомление хранит параметры и переводится при показе на языке страницы.
 */
final class I18n extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE regions ADD COLUMN short_name_en text;
            ALTER TABLE places ADD COLUMN name_en text, ADD COLUMN region_en text;
            CREATE INDEX places_name_en_trgm ON places USING gin (lower(name_en) gin_trgm_ops);
            ALTER TABLE users ADD COLUMN locale text NOT NULL DEFAULT 'ru' CHECK (locale IN ('ru', 'en'));
            ALTER TABLE notifications ADD COLUMN params jsonb;
            SQL);
    }

    public function down(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE notifications DROP COLUMN params;
            ALTER TABLE users DROP COLUMN locale;
            DROP INDEX places_name_en_trgm;
            ALTER TABLE places DROP COLUMN name_en, DROP COLUMN region_en;
            ALTER TABLE regions DROP COLUMN short_name_en;
            SQL);
    }
}
