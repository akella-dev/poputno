import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { routing } from "@/i18n/routing";
import { localizedPath, SITE_URL } from "@/i18n/seo";
import { api } from "@/lib/api";

type SeoData = {
    directions: { from: string; to: string }[];
    trips: { id: string; updated_at: string }[];
};

// Поездки появляются и уходят каждый день — список для карты сайта берём из
// API не чаще раза в час (кэш данных Next), а сам XML собираем на запрос:
// заранее его собрал бы `next build`, где API нет, — и карта сайта целый час
// была бы пустой.
const revalidate = 3600;

/** Адрес во всех языковых версиях: сам адрес — русский, остальные — в hreflang. */
function entry(
    path: string,
    rest: Omit<MetadataRoute.Sitemap[number], "url" | "alternates"> = {},
): MetadataRoute.Sitemap[number] {
    return {
        url: SITE_URL + localizedPath(path, routing.defaultLocale),
        alternates: {
            languages: Object.fromEntries(
                routing.locales.map((l) => [
                    l,
                    SITE_URL + localizedPath(path, l),
                ]),
            ),
        },
        ...rest,
    };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    await connection();
    const now = new Date();
    const data = await api<SeoData>("/seo/sitemap", {
        locale: routing.defaultLocale,
        revalidate,
    }).catch(() => ({ directions: [], trips: [] }) satisfies SeoData);

    return [
        entry("/", {
            changeFrequency: "daily",
            priority: 1,
            lastModified: now,
        }),
        entry("/search", { changeFrequency: "daily", priority: 0.8 }),
        entry("/demand", { changeFrequency: "daily", priority: 0.5 }),
        ...data.directions.map((d) =>
            entry(`/routes/${d.from}/${d.to}`, {
                changeFrequency: "daily",
                priority: 0.7,
                lastModified: now,
            }),
        ),
        ...data.trips.map((t) =>
            entry(`/trips/${t.id}`, {
                changeFrequency: "hourly",
                priority: 0.6,
                lastModified: new Date(t.updated_at),
            }),
        ),
    ];
}
