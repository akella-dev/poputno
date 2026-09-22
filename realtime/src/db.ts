import pg from "pg";
import { config } from "./config.ts";

export const db = new pg.Pool({ connectionString: config.databaseUrl, max: 10, statement_timeout: 5000 });

export type Role = "driver" | "passenger";

/** Роль пользователя в поездке: водитель или пассажир с подтверждённой бронью. */
export async function roleInTrip(tripId: string, userId: string): Promise<Role | null> {
    const { rows } = await db.query<{ role: Role }>(
        `SELECT CASE WHEN t.driver_id = $2 THEN 'driver' ELSE 'passenger' END AS role
           FROM trips t
          WHERE t.id = $1
            AND (t.driver_id = $2 OR EXISTS (
                 SELECT 1 FROM bookings b WHERE b.trip_id = t.id AND b.passenger_id = $2
                    AND b.status IN ('confirmed', 'completed')))`,
        [tripId, userId],
    );
    return rows[0]?.role ?? null;
}

/**
 * Собеседник в переписке по поездке: диалог — это поездка плюс пассажир,
 * участников ровно двое. Возвращает id второго, если спрашивающий в диалоге
 * состоит; правило доступа — то же, что в api (App\Domain\Chat\Chat::access).
 */
export async function chatPeer(tripId: string, passengerId: string, userId: string): Promise<string | null> {
    const { rows } = await db.query<{ peer: string }>(
        `SELECT CASE WHEN t.driver_id = $3 THEN $2 ELSE t.driver_id END AS peer
           FROM trips t
          WHERE t.id = $1 AND t.driver_id <> $2 AND (t.driver_id = $3 OR $2 = $3)`,
        [tripId, passengerId, userId],
    );
    return rows[0]?.peer ?? null;
}

export async function tripByShareToken(token: string): Promise<string | null> {
    const { rows } = await db.query<{ trip_id: string }>(
        "SELECT trip_id FROM share_links WHERE token = $1 AND expires_at > now()",
        [token],
    );
    return rows[0]?.trip_id ?? null;
}

export async function tripStatus(tripId: string): Promise<string | null> {
    const { rows } = await db.query<{ status: string }>("SELECT status FROM trips WHERE id = $1", [tripId]);
    return rows[0]?.status ?? null;
}

export interface Progress {
    /** Секунды от отправления в ближайшей точке маршрута. */
    m: number;
    /** Насколько машина в стороне от маршрута, м. */
    offRouteM: number;
    departureAt: Date;
    durationS: number;
    stops: { bookingId: string; passengerId: string; type: "pickup" | "dropoff"; offsetS: number; label: string }[];
}

/**
 * Где машина на маршруте: проекция позиции на LineStringM даёт M — время по
 * расписанию. Опоздание = (сейчас − отправление) − M; прогноз до остановки =
 * её M − текущая M. Без запросов к движку маршрутов и его лимитов дальности.
 */
export async function progress(tripId: string, lat: number, lon: number): Promise<Progress | null> {
    const point = `SRID=4326;POINT(${lon} ${lat})`;
    const trip = await db.query<{ m: number; off: number; departure_at: Date; duration_s: number }>(
        `SELECT ST_InterpolatePoint(route, $2::geometry) AS m,
                ST_Distance(route_g, $2::geography) AS off,
                departure_at, duration_s
           FROM trips WHERE id = $1`,
        [tripId, point],
    );
    const row = trip.rows[0];
    if (!row) return null;
    const stops = await db.query<{ id: string; passenger_id: string; pickup_offset_s: number; dropoff_offset_s: number; pickup_label: string; dropoff_label: string }>(
        `SELECT id, passenger_id, pickup_offset_s, dropoff_offset_s, pickup_label, dropoff_label
           FROM bookings WHERE trip_id = $1 AND status IN ('confirmed', 'completed')`,
        [tripId],
    );
    return {
        m: Number(row.m),
        offRouteM: Number(row.off),
        departureAt: row.departure_at,
        durationS: Number(row.duration_s),
        stops: stops.rows.flatMap((b) => [
            { bookingId: b.id, passengerId: b.passenger_id, type: "pickup" as const, offsetS: b.pickup_offset_s, label: b.pickup_label },
            { bookingId: b.id, passengerId: b.passenger_id, type: "dropoff" as const, offsetS: b.dropoff_offset_s, label: b.dropoff_label },
        ]),
    };
}

/** Вершины маршрута с M — для симулятора движения. */
export async function routeVertices(tripId: string): Promise<{ lat: number; lon: number; m: number }[]> {
    const { rows } = await db.query<{ lat: number; lon: number; m: number }>(
        `SELECT ST_Y(d.geom) AS lat, ST_X(d.geom) AS lon, ST_M(d.geom) AS m
           FROM trips t, LATERAL ST_DumpPoints(t.route) d
          WHERE t.id = $1
          ORDER BY d.path`,
        [tripId],
    );
    return rows.map((r) => ({ lat: Number(r.lat), lon: Number(r.lon), m: Number(r.m) }));
}
