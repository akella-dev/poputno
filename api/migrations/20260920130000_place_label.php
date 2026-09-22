<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Подпись точки поездки на языке страницы. Подписи сохраняются как их ввёл
 * человек («Москва»); если подпись — название населённого пункта рядом с
 * точкой, английской версии отдаём его `name_en`. Адреса остаются как есть.
 */
final class PlaceLabel extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            CREATE INDEX places_name ON places (name);
            CREATE FUNCTION place_label(label text, pt geography, lang text) RETURNS text
            LANGUAGE sql STABLE PARALLEL SAFE AS $$
                SELECT CASE WHEN lang = 'en' THEN coalesce((
                    SELECT p.name_en FROM places p
                     WHERE ST_DWithin(p.point, pt, 30000) AND p.name = label
                     ORDER BY p.rank DESC LIMIT 1
                ), label) ELSE label END
            $$;
            SQL);
    }

    public function down(): void
    {
        $this->execute('DROP FUNCTION IF EXISTS place_label(text, geography, text); DROP INDEX IF EXISTS places_name;');
    }
}
