<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Запрос попутчика становится полноценным предложением: с комментарием для
 * водителей и ориентиром цены (считается при создании по типовой машине —
 * иначе водителю пришлось бы гадать, покроет ли заявка его расходы).
 * У совпадения появляется источник: нашла система или водитель пригласил сам.
 */
final class RequestOffer extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE ride_requests
                ADD COLUMN comment text,
                ADD COLUMN est_price integer,
                ADD COLUMN est_distance_m integer,
                ADD COLUMN est_duration_s integer;

            ALTER TABLE request_matches
                ADD COLUMN source text NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'invite'));
            SQL);
    }

    public function down(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE ride_requests
                DROP COLUMN IF EXISTS comment,
                DROP COLUMN IF EXISTS est_price,
                DROP COLUMN IF EXISTS est_distance_m,
                DROP COLUMN IF EXISTS est_duration_s;

            ALTER TABLE request_matches DROP COLUMN IF EXISTS source;
            SQL);
    }
}
