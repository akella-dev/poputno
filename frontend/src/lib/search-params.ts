import { dateKey } from "./format";
import type { Place } from "./types";

/** Параметры поиска в URL: страницу выдачи можно открыть по ссылке. */
export type SearchQuery = {
    from: Place;
    to: Place;
    date: string;
    seats: number;
};

export function toSearchParams(q: SearchQuery): URLSearchParams {
    const p = new URLSearchParams();
    p.set("from", `${q.from.point.lat},${q.from.point.lon}`);
    p.set("from_label", q.from.label);
    if (q.from.sublabel) p.set("from_sub", q.from.sublabel);
    p.set("from_radius", String(q.from.radius_m ?? 1200));
    p.set("to", `${q.to.point.lat},${q.to.point.lon}`);
    p.set("to_label", q.to.label);
    if (q.to.sublabel) p.set("to_sub", q.to.sublabel);
    p.set("to_radius", String(q.to.radius_m ?? 1200));
    p.set("date", q.date);
    p.set("seats", String(q.seats));
    return p;
}

function place(params: URLSearchParams, prefix: "from" | "to"): Place | null {
    const raw = params.get(prefix);
    const [lat, lon] = (raw ?? "").split(",").map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
        id: `${prefix}:${raw}`,
        source: "map",
        // Без подписи — координаты: понятны на любом языке.
        label:
            params.get(`${prefix}_label`) ??
            `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        sublabel: params.get(`${prefix}_sub`) ?? "",
        point: { lat, lon },
        radius_m: Number(params.get(`${prefix}_radius`) ?? 1200),
    };
}

export function fromSearchParams(
    params: URLSearchParams,
): Partial<SearchQuery> {
    return {
        from: place(params, "from") ?? undefined,
        to: place(params, "to") ?? undefined,
        date: params.get("date") ?? dateKey(),
        seats: Math.min(8, Math.max(1, Number(params.get("seats") ?? 1) || 1)),
    };
}

/** Точки пассажира на странице поездки — из адреса страницы. */
export type TripEnds = { from: Place; to: Place; seats: number };

export function tripEnds(params: URLSearchParams): TripEnds | null {
    const q = fromSearchParams(params);
    return q.from && q.to
        ? { from: q.from, to: q.to, seats: q.seats ?? 1 }
        : null;
}

/** Запрос к API поездки: те же параметры на сервере и в браузере — один кэш. */
export function tripQuery(ends: TripEnds | null) {
    if (!ends) return undefined;
    return {
        from: `${ends.from.point.lat},${ends.from.point.lon}`,
        to: `${ends.to.point.lat},${ends.to.point.lon}`,
        from_label: ends.from.label,
        to_label: ends.to.label,
        from_radius: ends.from.radius_m,
        to_radius: ends.to.radius_m,
        seats: ends.seats,
    };
}

/** Параметры для API: точка, подпись и радиус с каждой стороны. */
export function apiQuery(q: SearchQuery) {
    return {
        from: `${q.from.point.lat},${q.from.point.lon}`,
        to: `${q.to.point.lat},${q.to.point.lon}`,
        from_label: q.from.label,
        to_label: q.to.label,
        from_radius: q.from.radius_m ?? 1200,
        to_radius: q.to.radius_m ?? 1200,
        date: q.date,
        seats: q.seats,
    };
}
