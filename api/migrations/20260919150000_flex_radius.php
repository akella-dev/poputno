<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * «Гибкий» поиск по городу: запрос помнит, в каком радиусе пассажир готов сесть,
 * а бронь — как он доберётся до точки посадки (пешком или городским транспортом).
 */
final class FlexRadius extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE ride_requests
                ADD COLUMN origin_radius integer NOT NULL DEFAULT 1200,
                ADD COLUMN dest_radius integer NOT NULL DEFAULT 1200;
            ALTER TABLE bookings
                ADD COLUMN pickup_access text NOT NULL DEFAULT 'walk' CHECK (pickup_access IN ('walk', 'transit')),
                ADD COLUMN dropoff_access text NOT NULL DEFAULT 'walk' CHECK (dropoff_access IN ('walk', 'transit'));
            SQL);
    }

    public function down(): void
    {
        $this->execute(<<<'SQL'
            ALTER TABLE ride_requests DROP COLUMN origin_radius, DROP COLUMN dest_radius;
            ALTER TABLE bookings DROP COLUMN pickup_access, DROP COLUMN dropoff_access;
            SQL);
    }
}
