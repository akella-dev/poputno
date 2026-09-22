"use client";

import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

/**
 * Один сокет на вкладку. Cookie сессии уходит сама (тот же origin), поэтому
 * после входа/выхода соединение пересоздаётся — `resetSocket()`.
 */
export function getSocket(): Socket {
    if (!socket) {
        socket = io({
            path: "/socket.io",
            withCredentials: true,
            transports: ["websocket", "polling"],
        });
    }
    return socket;
}

export function resetSocket(): void {
    socket?.disconnect();
    socket = null;
}
