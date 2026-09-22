import polyline from "@mapbox/polyline";
import type { Point } from "./types";

export type LngLat = [number, number];

/** Полилиния API (точность 6) → координаты GeoJSON [долгота, широта]. */
export function decode(encoded: string): LngLat[] {
    return polyline.decode(encoded, 6).map(([lat, lon]) => [lon, lat]);
}

export const lngLat = (p: Point): LngLat => [p.lon, p.lat];

export function lineFeature(
    coordinates: LngLat[],
): GeoJSON.Feature<GeoJSON.LineString> {
    return {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates },
    };
}

export type Bounds = [LngLat, LngLat];

export function bounds(points: LngLat[]): Bounds | null {
    if (points.length === 0) return null;
    let [minX, minY] = points[0];
    let [maxX, maxY] = points[0];
    for (const [x, y] of points) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
    }
    return [
        [minX, minY],
        [maxX, maxY],
    ];
}

/** Дуга между двумя точками — для потоков на карте спроса. */
export function arc(a: Point, b: Point, steps = 32): LngLat[] {
    const out: LngLat[] = [];
    const dx = b.lon - a.lon;
    const dy = b.lat - a.lat;
    const len = Math.hypot(dx, dy) || 1;
    // Выгибаем вправо по ходу движения: поток читается как дуга, а не как
    // дорога, и встречные направления расходятся, а не ложатся друг на друга.
    const lift = len * 0.16;
    const nx = dy / len;
    const ny = -dx / len;
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const bend = Math.sin(Math.PI * t) * lift;
        out.push([a.lon + dx * t + bend * nx, a.lat + dy * t + bend * ny]);
    }
    return out;
}

/** Точка на полилинии по доле пути 0..1 — для анимации на главной. */
export function along(line: LngLat[], fraction: number): LngLat {
    if (line.length === 1) return line[0];
    const lengths: number[] = [0];
    for (let i = 1; i < line.length; i++) {
        lengths.push(
            lengths[i - 1] +
                Math.hypot(
                    line[i][0] - line[i - 1][0],
                    line[i][1] - line[i - 1][1],
                ),
        );
    }
    const target =
        lengths[lengths.length - 1] * Math.min(1, Math.max(0, fraction));
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < target) i++;
    const span = lengths[i] - lengths[i - 1] || 1;
    const t = (target - lengths[i - 1]) / span;
    return [
        line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t,
        line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t,
    ];
}
