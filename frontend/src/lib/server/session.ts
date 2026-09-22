import "server-only";

import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { cache } from "react";

import { redirect } from "@/i18n/navigation";
import type { Me } from "@/lib/types";

import { serverApi } from "./api";

/**
 * Слой доступа к сессии (DAL): кто смотрит страницу. Сессию проверяет API
 * (cookie `sid` → Redis) — Next ей не доверяет на слово. `cache` — один запрос
 * на рендер, сколько бы компонентов ни спросили.
 */
export const getMe = cache(async (): Promise<Me | null> => {
    if (!(await cookies()).has("sid")) return null;
    // Недействительная сессия — это `{ user: null }`. Ошибку (API недоступен)
    // не глотаем: «не знаю, кто ты» ≠ «ты не вошёл» — пусть покажется страница
    // ошибки, а не форма входа.
    return (await serverApi<{ user: Me | null }>("/session")).user;
});

/**
 * Страница только для вошедших: гость уходит на вход ещё до рендера — без
 * мелькания страницы. `path` — куда вернуть после входа (без префикса языка).
 */
export async function requireMe(path: string): Promise<Me> {
    const me = await getMe();
    if (!me) {
        redirect({
            href: `/login?next=${encodeURIComponent(path)}`,
            locale: await getLocale(),
        });
    }
    return me!;
}
