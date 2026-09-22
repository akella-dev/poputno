import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";

import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

/** Разделы только для вошедших (пути без префикса языка). */
const PRIVATE = [
    /^\/admin(\/|$)/,
    /^\/offer(\/|$)/,
    /^\/messages(\/|$)/,
    /^\/me(\/|$)/,
    /^\/live\//,
];

/**
 * Next 16 называет middleware «proxy». Здесь две вещи:
 *
 * 1. Оптимистичная проверка входа (как советует документация Next): гостя без
 *    cookie сессии отправляем на вход до рендера — закрытая страница даже не
 *    начинает рисоваться. Саму сессию проверяет сервер страницы (DAL,
 *    `lib/server/session.ts`): cookie может оказаться просроченной.
 * 2. Язык — по префиксу адреса, затем cookie NEXT_LOCALE и Accept-Language.
 */
export default function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const prefix = routing.locales.find(
        (l) =>
            l !== routing.defaultLocale &&
            (pathname === `/${l}` || pathname.startsWith(`/${l}/`)),
    );
    const path = prefix ? pathname.slice(prefix.length + 1) || "/" : pathname;

    if (PRIVATE.some((r) => r.test(path)) && !request.cookies.has("sid")) {
        const url = request.nextUrl.clone();
        url.pathname = `${prefix ? `/${prefix}` : ""}/login`;
        url.search = `?next=${encodeURIComponent(path + search)}`;
        return NextResponse.redirect(url);
    }

    return intl(request);
}

export const config = {
    // Всё, кроме API, realtime, служебных путей Next и файлов. `api/` со
    // слэшем: иначе мимо i18n ушли бы и страницы, чей путь начинается на «api».
    matcher: "/((?!api/|socket\\.io|healthz|media/|_next|_vercel|.*\\..*).*)",
};
