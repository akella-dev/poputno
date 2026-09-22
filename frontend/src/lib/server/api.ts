import "server-only";

import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { api, ApiError, type RequestOptions } from "@/lib/api";

type ServerOptions = RequestOptions & {
    /**
     * Передать cookie посетителя (ответ персональный, страница динамическая).
     * Для публичных данных — false: ответ можно кэшировать для всех.
     */
    auth?: boolean;
};

/** Вызов API из серверного компонента — на языке страницы и, если нужно, от имени посетителя. */
export async function serverApi<T>(
    path: string,
    { auth = true, ...options }: ServerOptions = {},
): Promise<T> {
    const locale = options.locale ?? (await getLocale());
    const cookie = auth ? (await cookies()).toString() : undefined;
    return api<T>(path, { ...options, locale, cookie: cookie || undefined });
}

/** То же, но 404 — это `null`: страница сама решает, звать ли notFound(). */
export async function serverApiOrNull<T>(
    path: string,
    options: ServerOptions = {},
): Promise<T | null> {
    try {
        return await serverApi<T>(path, options);
    } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
    }
}
