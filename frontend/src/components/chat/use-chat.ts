"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import type { Chat, ChatMessage } from "@/lib/types";

export type Outgoing = { text?: string; file?: File };

/** Черновик уходит с временным отрицательным id — настоящий даёт сервер. */
const tempId = () => -Date.now() - Math.floor(Math.random() * 1000);

/** «Печатает» живёт секунды: собеседник мог закрыть вкладку, а не задуматься. */
const TYPING_MS = 4000;
/** Чаще не сообщаем о наборе — событие и так идёт на каждое нажатие. */
const TYPING_EVERY_MS = 2500;

/**
 * Один диалог: история, живые события (сообщение, прочтение, набор текста) и
 * отправка. Отправленное появляется в ленте сразу — ждать ответа сервера,
 * глядя на пустое поле, незачем.
 */
export function useChat(trip: string, passenger: string, myId: string) {
    const client = useQueryClient();
    const key = ["chat", trip, passenger];
    const [typing, setTyping] = useState(false);
    const typingUntil = useRef<ReturnType<typeof setTimeout> | null>(null);
    const told = useRef(0);

    const query = useQuery({
        queryKey: key,
        queryFn: () => api<Chat>(`/chats/${trip}/${passenger}`),
    });

    const patch = (fn: (chat: Chat) => Chat) =>
        client.setQueryData<Chat>(key, (prev) => (prev ? fn(prev) : prev));

    useEffect(() => {
        const socket = getSocket();
        let seen: ReturnType<typeof setTimeout> | null = null;

        const onMessage = (
            m: ChatMessage & { trip_id: string; passenger_id: string },
        ) => {
            if (m.trip_id !== trip || m.passenger_id !== passenger) return;
            patch((chat) =>
                chat.messages.some((x) => x.id === m.id)
                    ? chat
                    : { ...chat, messages: [...chat.messages, m] },
            );
            // Диалог открыт — сообщение прочитано: счётчик в шапке не должен
            // гореть над тем, что человек видит. Прочтение отмечает сервер при
            // чтении диалога, поэтому перечитываем — но не на каждую реплику.
            if (
                m.sender_id !== myId &&
                document.visibilityState === "visible"
            ) {
                if (seen) clearTimeout(seen);
                seen = setTimeout(() => {
                    void client.invalidateQueries({ queryKey: key });
                    void client.invalidateQueries({ queryKey: ["chats"] });
                    void client.invalidateQueries({
                        queryKey: ["notifications"],
                    });
                }, 500);
            }
        };

        const onRead = (e: { trip_id: string; passenger_id: string }) => {
            if (e.trip_id !== trip || e.passenger_id !== passenger) return;
            patch((chat) => ({
                ...chat,
                messages: chat.messages.map((m) =>
                    m.sender_id === myId && !m.read ? { ...m, read: true } : m,
                ),
            }));
        };

        const onTyping = (e: {
            trip_id: string;
            passenger_id: string;
            user_id: string;
        }) => {
            if (
                e.trip_id !== trip ||
                e.passenger_id !== passenger ||
                e.user_id === myId
            )
                return;
            setTyping(true);
            if (typingUntil.current) clearTimeout(typingUntil.current);
            typingUntil.current = setTimeout(() => setTyping(false), TYPING_MS);
        };

        socket.on("message", onMessage);
        socket.on("message.read", onRead);
        socket.on("chat:typing", onTyping);
        return () => {
            socket.off("message", onMessage);
            socket.off("message.read", onRead);
            socket.off("chat:typing", onTyping);
            if (seen) clearTimeout(seen);
            if (typingUntil.current) clearTimeout(typingUntil.current);
        };
    }, [trip, passenger, myId]); // eslint-disable-line react-hooks/exhaustive-deps

    const send = useMutation({
        mutationFn: async ({ text, file }: Outgoing & { draft: number }) => {
            if (!file)
                return api<{ message: ChatMessage }>(
                    `/chats/${trip}/${passenger}`,
                    { method: "POST", body: { body: text } },
                );
            const form = new FormData();
            if (text) form.append("body", text);
            form.append("file", file, file.name);
            return api<{ message: ChatMessage }>(
                `/chats/${trip}/${passenger}`,
                { method: "POST", body: form },
            );
        },
        onMutate: ({ text, file, draft }) => {
            const preview =
                file && file.type.startsWith("image/")
                    ? URL.createObjectURL(file)
                    : null;
            patch((chat) => ({
                ...chat,
                messages: [
                    ...chat.messages,
                    {
                        id: draft,
                        sender_id: myId,
                        body: text ?? null,
                        attachment: file
                            ? {
                                  kind: preview ? "image" : "file",
                                  name: file.name,
                                  mime: file.type,
                                  size: file.size,
                                  url: preview ?? "",
                                  thumb_url: preview,
                                  width: null,
                                  height: null,
                              }
                            : null,
                        created_at: new Date().toISOString(),
                        read: false,
                        pending: true,
                    },
                ],
            }));
            return { preview };
        },
        onSuccess: ({ message }, { draft }, ctx) => {
            if (ctx?.preview) URL.revokeObjectURL(ctx.preview);
            patch((chat) => ({
                ...chat,
                messages: chat.messages
                    .filter((m) => m.id !== message.id)
                    .map((m) => (m.id === draft ? message : m)),
            }));
            void client.invalidateQueries({ queryKey: ["chats"] });
        },
        onError: (_e, { draft }, ctx) => {
            if (ctx?.preview) URL.revokeObjectURL(ctx.preview);
            patch((chat) => ({
                ...chat,
                messages: chat.messages.filter((m) => m.id !== draft),
            }));
        },
    });

    return {
        ...query,
        typing,
        sending: send.isPending,
        send: (out: Outgoing) => send.mutateAsync({ ...out, draft: tempId() }),
        /** Сообщить собеседнику, что мы набираем текст. */
        touch() {
            const now = Date.now();
            if (now - told.current < TYPING_EVERY_MS) return;
            told.current = now;
            getSocket().emit("chat:typing", {
                tripId: trip,
                passengerId: passenger,
            });
        },
    };
}
