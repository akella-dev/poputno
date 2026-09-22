<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/**
 * Исходная схема «Попутно». Геометрия — SRID 4326.
 *
 * Ключевое решение — маршрут поездки как LineStringM, где M — секунды от
 * отправления: время проезда любой точки маршрута даёт один вызов
 * ST_InterpolatePoint, без отдельной таблицы расписания.
 */
final class InitSchema extends AbstractMigration
{
    public function up(): void
    {
        $this->execute(<<<'SQL'
            CREATE EXTENSION IF NOT EXISTS postgis;
            CREATE EXTENSION IF NOT EXISTS pg_trgm;
            CREATE EXTENSION IF NOT EXISTS citext;

            -- Справочники из OpenStreetMap -------------------------------------

            CREATE TABLE regions (
                id serial PRIMARY KEY,
                name text NOT NULL,
                short_name text NOT NULL,
                geom geometry(MultiPolygon, 4326) NOT NULL
            );
            CREATE INDEX regions_geom ON regions USING gist (geom);

            -- Населённые пункты: автодополнение и узлы пересадок.
            CREATE TABLE places (
                id bigint PRIMARY KEY,
                name text NOT NULL,
                kind text NOT NULL CHECK (kind IN ('city', 'town', 'village', 'hamlet')),
                population integer,
                region text,
                point geography(Point, 4326) NOT NULL,
                -- Вес в выдаче: город выше деревни с тем же названием.
                rank integer NOT NULL
            );
            CREATE INDEX places_point ON places USING gist (point);
            CREATE INDEX places_name_trgm ON places USING gin (lower(name) gin_trgm_ops);
            CREATE INDEX places_hubs ON places (population) WHERE population >= 10000;

            -- Где машине законно остановиться: вход «умной точки посадки».
            CREATE TABLE stop_points (
                id bigserial PRIMARY KEY,
                osm_id text NOT NULL UNIQUE,
                kind text NOT NULL CHECK (kind IN ('fuel', 'bus_stop', 'parking', 'rest_area')),
                name text,
                point geography(Point, 4326) NOT NULL
            );
            CREATE INDEX stop_points_point ON stop_points USING gist (point);

            -- Ориентировочные цены топлива, ₽ за литр (электро — за кВт·ч).
            CREATE TABLE fuel_prices (
                fuel text PRIMARY KEY,
                price numeric(6, 2) NOT NULL CHECK (price > 0),
                updated_at timestamptz NOT NULL DEFAULT now()
            );
            INSERT INTO fuel_prices (fuel, price) VALUES
                ('ai92', 62.00), ('ai95', 68.00), ('diesel', 74.00), ('lpg', 32.00), ('electric', 20.00);

            -- Люди и машины ----------------------------------------------------

            CREATE TABLE users (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                email citext NOT NULL UNIQUE,
                password_hash text NOT NULL,
                name text NOT NULL,
                phone text,
                bio text,
                birth_year smallint,
                avatar_seed text NOT NULL,
                -- Предпочтения в поездке: разговорчивость, музыка, курение, животные.
                prefs jsonb NOT NULL DEFAULT '{}',
                -- Кому уходит SOS: [{ name, email }].
                trusted_contacts jsonb NOT NULL DEFAULT '[]',
                created_at timestamptz NOT NULL DEFAULT now()
            );

            CREATE TABLE cars (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
                brand text NOT NULL,
                model text NOT NULL,
                color text NOT NULL,
                plate text,
                fuel text NOT NULL REFERENCES fuel_prices (fuel),
                -- Расход на 100 км: литры или кВт·ч.
                consumption numeric(4, 1) NOT NULL CHECK (consumption > 0),
                seats smallint NOT NULL CHECK (seats BETWEEN 1 AND 8),
                archived boolean NOT NULL DEFAULT false,
                created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX cars_user ON cars (user_id) WHERE NOT archived;

            -- Поездки ------------------------------------------------------------

            CREATE TABLE trips (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                driver_id uuid NOT NULL REFERENCES users,
                car_id uuid NOT NULL REFERENCES cars,
                origin geography(Point, 4326) NOT NULL,
                origin_label text NOT NULL,
                dest geography(Point, 4326) NOT NULL,
                dest_label text NOT NULL,
                departure_at timestamptz NOT NULL,
                arrival_at timestamptz NOT NULL,
                -- Маршрут без пассажиров и текущий, с заездами за подтверждёнными.
                base_route geometry(LineStringM, 4326) NOT NULL,
                route geometry(LineStringM, 4326) NOT NULL,
                route_g geography(LineString, 4326)
                    GENERATED ALWAYS AS (ST_Force2D(route)::geography) STORED,
                distance_m integer NOT NULL,
                duration_s integer NOT NULL,
                toll_m integer NOT NULL DEFAULT 0,
                seats_total smallint NOT NULL,
                seats_free smallint NOT NULL,
                max_detour_s integer NOT NULL,
                -- Цена места на весь маршрут и честный потолок из расчёта расходов.
                price integer NOT NULL,
                price_cap integer NOT NULL,
                cost jsonb NOT NULL,
                instant_booking boolean NOT NULL DEFAULT false,
                comment text,
                status text NOT NULL DEFAULT 'published'
                    CHECK (status IN ('published', 'in_progress', 'completed', 'cancelled')),
                started_at timestamptz,
                finished_at timestamptz,
                created_at timestamptz NOT NULL DEFAULT now(),
                CHECK (seats_free BETWEEN 0 AND seats_total),
                CHECK (price > 0 AND price <= price_cap)
            );
            CREATE INDEX trips_route_g ON trips USING gist (route_g);
            CREATE INDEX trips_departure ON trips (departure_at) WHERE status = 'published';
            CREATE INDEX trips_driver ON trips (driver_id, departure_at DESC);

            -- Города на маршруте со временем проезда: связи для пересадок (CSA).
            CREATE TABLE trip_hubs (
                trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
                place_id bigint NOT NULL REFERENCES places,
                seq smallint NOT NULL,
                offset_s integer NOT NULL,
                fraction double precision NOT NULL,
                distance_m integer NOT NULL,
                PRIMARY KEY (trip_id, place_id)
            );
            CREATE INDEX trip_hubs_place ON trip_hubs (place_id);

            CREATE TABLE bookings (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
                passenger_id uuid NOT NULL REFERENCES users,
                seats smallint NOT NULL CHECK (seats BETWEEN 1 AND 8),
                pickup geography(Point, 4326) NOT NULL,
                pickup_label text NOT NULL,
                pickup_kind text,
                pickup_walk_s integer NOT NULL DEFAULT 0,
                dropoff geography(Point, 4326) NOT NULL,
                dropoff_label text NOT NULL,
                dropoff_kind text,
                dropoff_walk_s integer NOT NULL DEFAULT 0,
                -- Секунды от отправления поездки: пересчитываются вместе с маршрутом.
                pickup_offset_s integer NOT NULL,
                dropoff_offset_s integer NOT NULL,
                detour_s integer NOT NULL DEFAULT 0,
                distance_m integer NOT NULL,
                price integer NOT NULL,
                price_parts jsonb NOT NULL,
                message text,
                -- Поездка с пересадкой: плечи одного путешествия.
                journey_id uuid,
                leg smallint,
                status text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled', 'completed')),
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX bookings_trip ON bookings (trip_id);
            CREATE INDEX bookings_passenger ON bookings (passenger_id, created_at DESC);
            CREATE UNIQUE INDEX bookings_one_active ON bookings (trip_id, passenger_id)
                WHERE status IN ('pending', 'confirmed');

            -- Спрос --------------------------------------------------------------

            CREATE TABLE ride_requests (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                passenger_id uuid NOT NULL REFERENCES users,
                origin geography(Point, 4326) NOT NULL,
                origin_label text NOT NULL,
                dest geography(Point, 4326) NOT NULL,
                dest_label text NOT NULL,
                window_start timestamptz NOT NULL,
                window_end timestamptz NOT NULL,
                seats smallint NOT NULL CHECK (seats BETWEEN 1 AND 8),
                status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'expired')),
                created_at timestamptz NOT NULL DEFAULT now(),
                CHECK (window_end > window_start)
            );
            CREATE INDEX ride_requests_open ON ride_requests (window_start) WHERE status = 'open';
            CREATE INDEX ride_requests_origin ON ride_requests USING gist (origin);
            CREATE INDEX ride_requests_dest ON ride_requests USING gist (dest);

            CREATE TABLE request_matches (
                request_id uuid NOT NULL REFERENCES ride_requests ON DELETE CASCADE,
                trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
                detour_s integer NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY (request_id, trip_id)
            );

            -- Общение и репутация ----------------------------------------------

            -- Диалог = поездка + пассажир: водитель переписывается с каждым отдельно.
            CREATE TABLE messages (
                id bigserial PRIMARY KEY,
                trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
                passenger_id uuid NOT NULL REFERENCES users,
                sender_id uuid NOT NULL REFERENCES users,
                body text NOT NULL,
                read_at timestamptz,
                created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX messages_thread ON messages (trip_id, passenger_id, id);

            CREATE TABLE reviews (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
                author_id uuid NOT NULL REFERENCES users,
                target_id uuid NOT NULL REFERENCES users,
                -- Роль того, о ком отзыв.
                role text NOT NULL CHECK (role IN ('driver', 'passenger')),
                rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
                text text,
                created_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE (trip_id, author_id, target_id),
                CHECK (author_id <> target_id)
            );
            CREATE INDEX reviews_target ON reviews (target_id, created_at DESC);

            CREATE TABLE notifications (
                id bigserial PRIMARY KEY,
                user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
                type text NOT NULL,
                title text NOT NULL,
                body text NOT NULL,
                link text,
                read_at timestamptz,
                created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX notifications_user ON notifications (user_id, id DESC);

            -- Безопасность в поездке -------------------------------------------

            CREATE TABLE share_links (
                token text PRIMARY KEY,
                trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
                user_id uuid NOT NULL REFERENCES users,
                expires_at timestamptz NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            );

            CREATE TABLE sos_events (
                id bigserial PRIMARY KEY,
                trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
                user_id uuid NOT NULL REFERENCES users,
                point geography(Point, 4326),
                created_at timestamptz NOT NULL DEFAULT now()
            );
            SQL);
    }

    public function down(): void
    {
        $this->execute(<<<'SQL'
            DROP TABLE IF EXISTS sos_events, share_links, notifications, reviews, messages,
                request_matches, ride_requests, bookings, trip_hubs, trips, cars, users,
                fuel_prices, stop_points, places, regions;
            SQL);
    }
}
