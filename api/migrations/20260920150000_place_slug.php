<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Адресный кусок города для страниц направлений: «Санкт-Петербург» →
 * `saint-petersburg`. Слаг один для обоих языков (из английского названия) —
 * так русская и английская версии страницы живут по парным адресам, и
 * hreflang их связывает.
 */
final class PlaceSlug extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE places ADD COLUMN slug text
                GENERATED ALWAYS AS (
                    trim(both '-' from lower(regexp_replace(coalesce(name_en, name), '[^A-Za-z0-9]+', '-', 'g')))
                ) STORED;
            -- Города-узлы (от 10 тыс. жителей): по ним ищем направление из адреса.
            CREATE INDEX places_slug ON places (slug) WHERE population >= 10000;
            SQL);
    }

    public function down(): void
    {
        $this->execute('DROP INDEX IF EXISTS places_slug; ALTER TABLE places DROP COLUMN slug;');
    }
}
