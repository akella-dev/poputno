import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import type en from "../../messages/en.json";
import { asLocale, seo } from "./seo";

type PageKey = keyof (typeof en)["pages"];

type Options = {
    /** Путь без префикса языка — для canonical и hreflang. */
    path?: string;
    /** false — страница закрыта от индексации. */
    index?: boolean;
};

/**
 * `generateMetadata` простой страницы: заголовок и описание на языке адреса.
 * Описание — ключ `pages.{key}Description`, если он есть.
 */
export function pageMetadata(
    key: PageKey,
    { path, index = true }: Options = {},
) {
    return async ({
        params,
    }: {
        params: Promise<{ locale: string }>;
    }): Promise<Metadata> => {
        const locale = asLocale((await params).locale);
        const t = await getTranslations({ locale, namespace: "pages" });
        const brand = await getTranslations({ locale, namespace: "brand" });
        const descriptionKey = `${key}Description` as PageKey;
        return seo({
            locale,
            title: t(key),
            description: t.has(descriptionKey) ? t(descriptionKey) : undefined,
            path,
            index,
            siteName: brand("name"),
        });
    };
}
