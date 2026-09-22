import type { Metadata } from "next";

import { routing, type Locale } from "./routing";

/**
 * Публичный адрес сайта: из него — абсолютные ссылки в canonical, OG и sitemap.
 * Значение приходит из .env (в контейнер — через docker compose, при локальном
 * запуске Next читает frontend/.env). Адрес в коде — последняя подстраховка:
 * этот модуль попадает и в клиентский бандл, где переменных окружения нет,
 * и падать там из-за настройки нельзя.
 */
export const SITE_URL = (
    process.env.SITE_URL ?? "http://localhost:8080"
).replace(/\/$/, "");

const OG_LOCALE: Record<Locale, string> = { ru: "ru_RU", en: "en_GB" };

export function asLocale(value: string): Locale {
    return (routing.locales as readonly string[]).includes(value)
        ? (value as Locale)
        : routing.defaultLocale;
}

/** Путь на языке: русский — без префикса, английский — под /en. */
export function localizedPath(path: string, locale: Locale): string {
    if (locale === routing.defaultLocale) return path;
    return `/${locale}${path === "/" ? "" : path}`;
}

/**
 * canonical и hreflang страницы: у каждой языковой версии — своя canonical,
 * версии ссылаются друг на друга, x-default — русская (основная аудитория).
 */
export function alternates(
    path: string,
    locale: Locale,
): Metadata["alternates"] {
    return {
        canonical: localizedPath(path, locale),
        languages: {
            ...Object.fromEntries(
                routing.locales.map((l) => [l, localizedPath(path, l)]),
            ),
            "x-default": localizedPath(path, routing.defaultLocale),
        },
    };
}

type Seo = {
    locale: Locale;
    title: string;
    description?: string;
    /** Путь без префикса языка; без него — ни canonical, ни hreflang. */
    path?: string;
    /** false — noindex: личные и служебные страницы, выдача с параметрами. */
    index?: boolean;
    /** Ходить ли по ссылкам со страницы: по умолчанию да, даже при noindex. */
    follow?: boolean;
    /**
     * Сегмент со своим `opengraph-image`. По умолчанию — корень языка: у
     * большинства страниц картинка общая. Адрес строим сами, абсолютный:
     * иначе Next в dev подставит внутренний localhost:3000, а у русской
     * версии — служебный префикс /ru.
     */
    imagePath?: string;
    siteName: string;
};

/**
 * Метаданные страницы целиком: title, description, canonical/hreflang, robots,
 * Open Graph и Twitter. Open Graph у страницы заменяет родительский целиком
 * (в Next метаданные сливаются поверхностно), поэтому собираем его здесь.
 * Картинку OG подставляет файл `opengraph-image` ближайшего сегмента.
 */
export function seo({
    locale,
    title,
    description,
    path,
    index = true,
    follow = true,
    imagePath = "/",
    siteName,
}: Seo): Metadata {
    const image = {
        url: `${SITE_URL}${localizedPath(imagePath === "/" ? "" : imagePath, locale)}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: title,
    };

    return {
        title,
        description,
        ...(path ? { alternates: alternates(path, locale) } : {}),
        robots: index
            ? { index: true, follow: true }
            : { index: false, follow },
        openGraph: {
            type: "website",
            siteName,
            title,
            description,
            locale: OG_LOCALE[locale],
            alternateLocale: routing.locales
                .filter((l) => l !== locale)
                .map((l) => OG_LOCALE[l]),
            ...(path ? { url: localizedPath(path, locale) } : {}),
            images: [image],
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
            images: [image.url],
        },
    };
}
