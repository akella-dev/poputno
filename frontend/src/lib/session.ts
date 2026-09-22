"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { usePathname, useRouter } from "@/i18n/navigation";

import { api } from "./api";
import { resetSocket } from "./socket";
import type { Me } from "./types";

/** Вошедший пользователь или null. 401 — не ошибка, а «гость». */
export function useMe() {
    return useQuery({
        queryKey: ["me"],
        // /session отвечает 200 и гостю ({ user: null}) — без 401 в консоли на каждой странице.
        queryFn: async () => (await api<{ user: Me | null }>("/session")).user,
        staleTime: 60_000,
    });
}

/** Страница только для вошедших: гостя отправляем на вход с возвратом. */
export function useRequireMe(): Me | null | undefined {
    const { data, isLoading } = useMe();
    const router = useRouter();
    // Путь без префикса языка: после входа роутер добавит его сам.
    const pathname = usePathname();
    useEffect(() => {
        if (!isLoading && data === null) {
            router.replace(
                `/login?next=${encodeURIComponent(pathname + window.location.search)}`,
            );
        }
    }, [data, isLoading, router, pathname]);
    return isLoading ? undefined : data;
}

export function useSessionActions() {
    const client = useQueryClient();
    const router = useRouter();
    return {
        /** После входа/регистрации: новый сокет с новой cookie и свежие данные. */
        signedIn(user: Me) {
            resetSocket();
            client.setQueryData(["me"], user);
            void client.invalidateQueries();
        },
        async signOut() {
            await api("/auth/logout", { method: "POST" }).catch(
                () => undefined,
            );
            resetSocket();
            client.setQueryData(["me"], null);
            client.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
            router.push("/");
        },
    };
}
