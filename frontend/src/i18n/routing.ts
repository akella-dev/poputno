import { defineRouting } from "next-intl/routing";

/**
 * Языки сайта. Русский — основной и без префикса («/search»), английский —
 * под «/en» («/en/search»): у русскоязычной аудитории адреса не меняются.
 */
export const routing = defineRouting({
    locales: ["ru", "en"],
    defaultLocale: "ru",
    localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];
