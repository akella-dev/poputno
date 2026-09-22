import { createServer } from "node:http";
import { Redis } from "ioredis";
import { Server } from "socket.io";
import { userFromCookie } from "./auth.ts";
import { config, log } from "./config.ts";
import { chatPeer, roleInTrip, tripByShareToken, tripStatus, type Role } from "./db.ts";
import { Live } from "./live.ts";

/**
 * Realtime-шлюз «Попутно».
 *
 * Комнаты: `user:<id>` — личные события (уведомления, сообщения, «печатает»);
 * `trip:<id>` — участники поездки и близкие по ссылке «где я».
 * События из api приходят через Redis pub/sub (канал `events`), позиции
 * машины — напрямую от водителя.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const redis = new Redis(config.redisUrl);
const subscriber = new Redis(config.redisUrl);

const http = createServer((req, res) => {
    if (req.url === "/healthz") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ status: "ok", sockets: io.engine.clientsCount }));
        return;
    }
    res.statusCode = 404;
    res.end();
});

const io = new Server(http, {
    path: "/socket.io",
    cors: { origin: config.corsOrigin, credentials: true },
});
const live = new Live(io, redis);

type Ack = (response: Record<string, unknown>) => void;
const noop: Ack = () => undefined;

io.use(async (socket, next) => {
    socket.data.userId = await userFromCookie(redis, socket.handshake.headers.cookie).catch(() => null);
    // Кэш ролей: сокет не спрашивает базу на каждую позицию.
    socket.data.roles = new Map<string, Role>();
    next();
});

io.on("connection", (socket) => {
    const userId: string | null = socket.data.userId;
    const roles: Map<string, Role> = socket.data.roles;
    // Собеседник по диалогу и когда о наборе сообщали в последний раз.
    const peers = new Map<string, string>();
    const typedAt = new Map<string, number>();
    if (userId) socket.join(`user:${userId}`);

    socket.on("trip:join", async (msg: { tripId?: string }, ack: Ack = noop) => {
        const tripId = String(msg?.tripId ?? "");
        if (!userId || !UUID.test(tripId)) return ack({ ok: false, error: "forbidden" });
        const role = await roleInTrip(tripId, userId);
        if (!role) return ack({ ok: false, error: "forbidden" });
        roles.set(tripId, role);
        await socket.join(`trip:${tripId}`);
        ack({ ok: true, role, last: await live.last(tripId), track: await live.track(tripId), simulating: live.running(tripId) });
    });

    socket.on("share:join", async (msg: { token?: string }, ack: Ack = noop) => {
        const token = String(msg?.token ?? "");
        const tripId = /^[A-Za-z0-9_-]{16,40}$/.test(token) ? await tripByShareToken(token) : null;
        if (!tripId) return ack({ ok: false, error: "not_found" });
        await socket.join(`trip:${tripId}`);
        ack({ ok: true, tripId, last: await live.last(tripId), track: await live.track(tripId) });
    });

    socket.on("trip:leave", (msg: { tripId?: string }) => {
        void socket.leave(`trip:${String(msg?.tripId ?? "")}`);
    });

    // «Печатает…»: событие живёт секунды и в базу не пишется — только
    // собеседнику. Пара диалога кэшируется на сокете: клиент шлёт это часто.
    socket.on("chat:typing", async (msg: { tripId?: string; passengerId?: string }) => {
        const tripId = String(msg?.tripId ?? "");
        const passengerId = String(msg?.passengerId ?? "");
        if (!userId || !UUID.test(tripId) || !UUID.test(passengerId)) return;
        const key = `${tripId}:${passengerId}`;
        if (Date.now() - (typedAt.get(key) ?? 0) < 1000) return;
        typedAt.set(key, Date.now());
        let peer = peers.get(key);
        if (peer === undefined) {
            peer = (await chatPeer(tripId, passengerId, userId)) ?? "";
            peers.set(key, peer);
        }
        if (peer) io.to(`user:${peer}`).emit("chat:typing", { trip_id: tripId, passenger_id: passengerId, user_id: userId });
    });

    // Позиция от водителя — только в начатой поездке.
    socket.on("location", async (msg: { tripId?: string; lat?: number; lon?: number; speed?: number; heading?: number; accuracy?: number }, ack: Ack = noop) => {
        const tripId = String(msg?.tripId ?? "");
        const lat = Number(msg?.lat);
        const lon = Number(msg?.lon);
        if (roles.get(tripId) !== "driver" || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
            return ack({ ok: false, error: "forbidden" });
        }
        if ((await tripStatus(tripId)) !== "in_progress") return ack({ ok: false, error: "not_started" });
        if (live.running(tripId)) live.stopSimulation(tripId);
        await live.update(tripId, {
            lat,
            lon,
            speed: Number.isFinite(msg.speed) ? Number(msg.speed) : null,
            heading: Number.isFinite(msg.heading) ? Number(msg.heading) : null,
            accuracy: Number.isFinite(msg.accuracy) ? Number(msg.accuracy) : null,
            ts: Date.now(),
            simulated: false,
        });
        ack({ ok: true });
    });

    socket.on("sim:start", async (msg: { tripId?: string; speed?: number }, ack: Ack = noop) => {
        const tripId = String(msg?.tripId ?? "");
        if (roles.get(tripId) !== "driver") return ack({ ok: false, error: "forbidden" });
        if ((await tripStatus(tripId)) !== "in_progress") return ack({ ok: false, error: "not_started" });
        const speed = Math.min(240, Math.max(1, Number(msg?.speed) || 30));
        await live.startSimulation(tripId, speed);
        ack({ ok: true });
    });

    socket.on("sim:stop", (msg: { tripId?: string }, ack: Ack = noop) => {
        const tripId = String(msg?.tripId ?? "");
        if (roles.get(tripId) !== "driver") return ack({ ok: false, error: "forbidden" });
        live.stopSimulation(tripId);
        ack({ ok: true });
    });
});

// События api → комнаты. Формат: { rooms: string[], event: string, payload: object }.
subscriber.subscribe("events").catch((e: unknown) => log("error", "Нет подписки на events", { error: String(e) }));
subscriber.on("message", (_channel: string, raw: string) => {
    try {
        const { rooms, event, payload } = JSON.parse(raw) as { rooms: string[]; event: string; payload: unknown };
        for (const room of rooms) io.to(room).emit(event, payload);
        // Поездка завершена — симулятору больше нечего делать.
        if (event === "trip.updated") {
            const p = payload as { trip_id?: string; status?: string };
            if (p.trip_id && (p.status === "completed" || p.status === "cancelled")) live.stopSimulation(p.trip_id);
        }
    } catch (e) {
        log("warn", "Битое событие из api", { error: String(e) });
    }
});

http.listen(config.port, () => log("info", "Realtime-шлюз запущен", { port: config.port }));

for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
        io.close();
        redis.disconnect();
        subscriber.disconnect();
        process.exit(0);
    });
}
