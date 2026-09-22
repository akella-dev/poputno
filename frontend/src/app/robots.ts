import type { MetadataRoute } from "next";

import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/i18n/seo";

/** Личное и служебное — мимо индекса; остальное открыто, карта сайта указана. */
const PRIVATE = [
    "/admin",
    "/me",
    "/messages",
    "/offer",
    "/live/",
    "/share/",
    "/login",
    "/register",
];

export default function robots(): MetadataRoute.Robots {
    const disallow = [
        ...PRIVATE,
        // Те же разделы под префиксом языка.
        ...routing.locales
            .filter((l) => l !== routing.defaultLocale)
            .flatMap((l) => PRIVATE.map((p) => `/${l}${p}`)),
        "/api/",
    ];

    return {
        rules: [{ userAgent: "*", allow: "/", disallow }],
        sitemap: `${SITE_URL}/sitemap.xml`,
        host: SITE_URL,
    };
}
