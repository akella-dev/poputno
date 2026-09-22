"use client";

import { useEffect, useState } from "react";

import { getSocket } from "@/lib/socket";
import type { LiveEta, LivePosition } from "@/lib/types";

type Join = {
    ok: boolean;
    error?: string;
    role?: "driver" | "passenger";
    last?: LivePosition | null;
    track?: [number, number][];
    simulating?: boolean;
    tripId?: string;
};

/**
 * Подписка на живую поездку: позиция машины, пройденный трек, прогноз
 * прибытия и состояние симулятора. `mode` — участник или гость по ссылке.
 */
export function useLive(target: { tripId: string } | { token: string } | null) {
    const [position, setPosition] = useState<LivePosition | null>(null);
    const [track, setTrack] = useState<[number, number][]>([]);
    const [eta, setEta] = useState<LiveEta | null>(null);
    const [simulating, setSimulating] = useState(false);
    const [joined, setJoined] = useState<Join | null>(null);
    const [sos, setSos] = useState<{
        name: string;
        point: { lat: number; lon: number } | null;
    } | null>(null);

    const key = target
        ? "tripId" in target
            ? `t:${target.tripId}`
            : `s:${target.token}`
        : "";

    useEffect(() => {
        if (!target) return;
        const socket = getSocket();
        let tripId = "tripId" in target ? target.tripId : "";

        const join = () => {
            const [event, payload] =
                "tripId" in target
                    ? ["trip:join", { tripId: target.tripId }]
                    : ["share:join", { token: target.token }];
            socket.emit(event, payload, (res: Join) => {
                setJoined(res);
                if (!res.ok) return;
                tripId = res.tripId ?? tripId;
                if (res.last) setPosition(res.last);
                if (res.track) setTrack(res.track);
                setSimulating(!!res.simulating);
            });
        };
        const onLocation = (p: LivePosition) => {
            if (p.tripId !== tripId) return;
            setPosition(p);
            setTrack((prev) => [...prev.slice(-999), [p.lat, p.lon]]);
        };
        const onEta = (e: LiveEta) => e.tripId === tripId && setEta(e);
        const onSim = (s: { tripId: string; running: boolean }) =>
            s.tripId === tripId && setSimulating(s.running);
        const onSos = (s: {
            name: string;
            point: { lat: number; lon: number } | null;
        }) => setSos(s);

        join();
        // После переподключения сокета (сон ноутбука, смена сети) — снова в комнату.
        socket.on("connect", join);
        socket.on("location", onLocation);
        socket.on("eta", onEta);
        socket.on("sim", onSim);
        socket.on("sos", onSos);
        return () => {
            socket.off("connect", join);
            socket.off("location", onLocation);
            socket.off("eta", onEta);
            socket.off("sim", onSim);
            socket.off("sos", onSos);
            if (tripId) socket.emit("trip:leave", { tripId });
        };
    }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

    return { position, track, eta, simulating, joined, sos };
}
