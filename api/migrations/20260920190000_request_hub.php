<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Город запроса — не «ближайший», а тот, что притягивает точку сильнее всех:
 * население, делённое на квадрат расстояния. Иначе заявка из Битцы попадает в
 * «Мосрентген», спрос Москвы дробится на пригороды, а карта спроса показывает
 * названия, которых пассажир не писал. Самостоятельные города (Пушкин, Сокол)
 * гравитация оставляет себе.
 *
 * Считается один раз при записи (триггер — чтобы это было верно и для сидера),
 * а не на каждый показ карты: перебор мест в радиусе стоил 200 мс на запрос.
 */
final class RequestHub extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            CREATE FUNCTION request_hub(p geography) RETURNS bigint
            LANGUAGE sql STABLE PARALLEL SAFE AS $$
                SELECT COALESCE(
                    (SELECT id FROM places
                      WHERE population >= 10000 AND ST_DWithin(point, p, 150000)
                      ORDER BY population::float / power(GREATEST(ST_Distance(point, p), 1000), 2) DESC
                      LIMIT 1),
                    -- Глушь без городов в радиусе: пусть будет хотя бы ближайший.
                    (SELECT id FROM places WHERE population >= 10000 ORDER BY point <-> p LIMIT 1)
                )
            $$;

            ALTER TABLE ride_requests
                ADD COLUMN origin_place_id bigint REFERENCES places(id),
                ADD COLUMN dest_place_id bigint REFERENCES places(id);

            CREATE FUNCTION ride_requests_set_hubs() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                NEW.origin_place_id := request_hub(NEW.origin);
                NEW.dest_place_id := request_hub(NEW.dest);
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER ride_requests_hubs
                BEFORE INSERT OR UPDATE OF origin, dest ON ride_requests
                FOR EACH ROW EXECUTE FUNCTION ride_requests_set_hubs();

            UPDATE ride_requests SET origin_place_id = request_hub(origin), dest_place_id = request_hub(dest);

            CREATE INDEX ride_requests_hubs_open ON ride_requests (origin_place_id, dest_place_id)
                WHERE status = 'open';
            SQL);
    }

    public function down(): void
    {
        $this->execute(<<<'SQL'
            DROP TRIGGER IF EXISTS ride_requests_hubs ON ride_requests;
            DROP FUNCTION IF EXISTS ride_requests_set_hubs();
            DROP INDEX IF EXISTS ride_requests_hubs_open;
            ALTER TABLE ride_requests
                DROP COLUMN IF EXISTS origin_place_id,
                DROP COLUMN IF EXISTS dest_place_id;
            DROP FUNCTION IF EXISTS request_hub(geography);
            SQL);
    }
}
