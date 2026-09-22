import type { Redis } from "ioredis";
import type { Server } from "socket.io";
import { log } from "./config.ts";
import { progress, routeVertices } from "./db.ts";

export interface Position {
    lat: number;
    lon: number;
    /** м/с */
    speed: number | null;
    /** градусы от севера */
    heading: number | null;
    accuracy: number | null;
    ts: number;
    simulated: boolean;
}

const TTL_S = 6 * 3600;
/** Прогноз прибытия пересчитывается не чаще раза в столько миллисекунд на поездку. */
const ETA_EVERY_MS = 8000;

/**
 * Живая поездка: последняя позиция и трек в Redis, раздача в комнату поездки,
 * прогноз прибытия к остановкам и симулятор движения для демонстрации.
 */
export class Live {
    private readonly lastEta = new Map<string, number>();
    private readonly sims = new Map<string, ReturnType<typeof setInterval>>();

    private readonly io: Server;
    private readonly redis: Redis;

    constructor(io: Server, redis: Redis) {
        this.io = io;
        this.redis = redis;
    }

    async last(tripId: string): Promise<Position | null> {
        const raw = await this.redis.get(`live:${tripId}`);
        return raw ? (JSON.parse(raw) as Position) : null;
    }

    async track(tripId: string): Promise<[number, number][]> {
        const raw = await this.redis.lrange(`live:${tripId}:track`, 0, 999);
        return raw.map((r) => JSON.parse(r) as [number, number]).reverse();
    }

    async update(tripId: string, pos: Position): Promise<void> {
        await this.redis
            .multi()
            .set(`live:${tripId}`, JSON.stringify(pos), "EX", TTL_S)
            .lpush(`live:${tripId}:track`, JSON.stringify([pos.lat, pos.lon]))
            .ltrim(`live:${tripId}:track`, 0, 999)
            .expire(`live:${tripId}:track`, TTL_S)
            .exec();
        this.io.to(`trip:${tripId}`).emit("location", { tripId, ...pos });

        const now = Date.now();
        if (now - (this.lastEta.get(tripId) ?? 0) >= ETA_EVERY_MS) {
            this.lastEta.set(tripId, now);
            this.eta(tripId, pos).catch((e: unknown) => log("warn", "ETA не посчитан", { tripId, error: String(e) }));
        }
    }

    /** Прогноз: сколько секунд по расписанию осталось до каждой остановки и финиша. */
    async eta(tripId: string, pos: Position): Promise<void> {
        const p = await progress(tripId, pos.lat, pos.lon);
        if (!p) return;
        // В симуляции часы виртуальные — опоздание по реальному времени бессмысленно.
        const delayS = pos.simulated ? 0 : Math.round((pos.ts - p.departureAt.getTime()) / 1000 - p.m);
        this.io.to(`trip:${tripId}`).emit("eta", {
            tripId,
            m: Math.round(p.m),
            delayS,
            offRouteM: Math.round(p.offRouteM),
            arrivalS: Math.max(0, Math.round(p.durationS - p.m)),
            stops: p.stops
                .filter((s) => s.offsetS >= p.m - 60)
                .map((s) => ({ ...s, etaS: Math.max(0, Math.round(s.offsetS - p.m)) }))
                .sort((a, b) => a.etaS - b.etaS),
        });
    }

    running(tripId: string): boolean {
        return this.sims.has(tripId);
    }

    /**
     * Симулятор: машина едет по настоящему маршруту поездки в `speed` раз
     * быстрее расписания. Стартует с последней известной точки (или с начала).
     */
    async startSimulation(tripId: string, speed: number): Promise<void> {
        this.stopSimulation(tripId);
        const vertices = await routeVertices(tripId);
        if (vertices.length < 2) return;
        const end = vertices[vertices.length - 1].m;

        let m = 0;
        const last = await this.last(tripId);
        if (last) {
            const p = await progress(tripId, last.lat, last.lon);
            if (p && p.m < end - 60) m = p.m;
        }

        let i = 0;
        const tickMs = 1000;
        const timer = setInterval(() => {
            m = Math.min(end, m + speed * (tickMs / 1000));
            while (i < vertices.length - 2 && vertices[i + 1].m < m) i++;
            const a = vertices[i];
            const b = vertices[i + 1];
            const span = b.m - a.m;
            const t = span > 0 ? Math.min(1, Math.max(0, (m - a.m) / span)) : 1;
            const lat = a.lat + (b.lat - a.lat) * t;
            const lon = a.lon + (b.lon - a.lon) * t;
            const distance = haversine(a, b);
            this.update(tripId, {
                lat,
                lon,
                speed: span > 0 ? distance / span : null,
                heading: bearing(a, b),
                accuracy: 5,
                ts: Date.now(),
                simulated: true,
            }).catch(() => undefined);
            if (m >= end) {
                this.stopSimulation(tripId);
                this.io.to(`trip:${tripId}`).emit("sim", { tripId, running: false, finished: true });
            }
        }, tickMs);
        this.sims.set(tripId, timer);
        this.io.to(`trip:${tripId}`).emit("sim", { tripId, running: true, speed });
        log("info", "Симуляция запущена", { tripId, speed, fromM: Math.round(m) });
    }

    stopSimulation(tripId: string): void {
        const timer = this.sims.get(tripId);
        if (timer) {
            clearInterval(timer);
            this.sims.delete(tripId);
            this.io.to(`trip:${tripId}`).emit("sim", { tripId, running: false });
        }
    }
}

type LatLon = { lat: number; lon: number };

function haversine(a: LatLon, b: LatLon): number {
    const r = 6_371_000;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLon = ((b.lon - a.lon) * Math.PI) / 180;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    return 2 * r * Math.asin(Math.min(1, Math.sqrt(x)));
}

function bearing(a: LatLon, b: LatLon): number {
    const φ1 = (a.lat * Math.PI) / 180;
    const φ2 = (b.lat * Math.PI) / 180;
    const Δλ = ((b.lon - a.lon) * Math.PI) / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
