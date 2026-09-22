import { getTranslations } from "next-intl/server";

import { asLocale } from "@/i18n/seo";
import { serverApiOrNull } from "@/lib/server/api";
import { ogImage, OG_SIZE, OG_TYPE } from "@/lib/og";
import type { Direction } from "@/lib/types";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "Попутно · Poputno";

export default async function DirectionOpengraphImage({
    params,
}: {
    params: Promise<{ locale: string; from: string; to: string }>;
}) {
    const { locale: raw, from, to } = await params;
    const locale = asLocale(raw);
    const t = await getTranslations({ locale, namespace: "og" });
    const direction = await serverApiOrNull<Direction>(
        `/directions/${from}/${to}`,
        {
            locale,
            auth: false,
            revalidate: 300,
        },
    );
    if (!direction) {
        return ogImage({ badge: t("directionBadge"), title: t("title") });
    }

    const d = await getTranslations({ locale, namespace: "direction" });
    return ogImage({
        badge: t("directionBadge"),
        title: `${direction.from.name} → ${direction.to.name}`,
        lines: [
            d("statTrips", { count: direction.stats.trips }),
            ...(direction.stats.price === null
                ? []
                : [d("statPrice", { price: `${direction.stats.price} ₽` })]),
        ],
    });
}
