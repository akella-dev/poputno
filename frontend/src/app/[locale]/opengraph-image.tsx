import { getTranslations } from "next-intl/server";

import { asLocale } from "@/i18n/seo";
import { ogImage, OG_SIZE, OG_TYPE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "Попутно · Poputno";

export default async function OpengraphImage({
    params,
}: {
    params: Promise<{ locale: string }>;
}) {
    const locale = asLocale((await params).locale);
    const t = await getTranslations({ locale, namespace: "og" });

    return ogImage({
        badge: t("badge"),
        title: t("title"),
        lines: [t("line1"), t("line2")],
    });
}
