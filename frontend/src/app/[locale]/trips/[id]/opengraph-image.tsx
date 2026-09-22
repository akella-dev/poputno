import { getFormatter, getTranslations } from "next-intl/server";

import { asLocale } from "@/i18n/seo";
import { serverApiOrNull } from "@/lib/server/api";
import { ogImage, OG_SIZE, OG_TYPE } from "@/lib/og";
import type { TripDetails } from "@/lib/types";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "Попутно · Poputno";

/** Карточка ссылки на поездку: маршрут, дата и цена прямо на картинке. */
export default async function TripOpengraphImage({
    params,
}: {
    params: Promise<{ locale: string; id: string }>;
}) {
    const { locale: raw, id } = await params;
    const locale = asLocale(raw);
    const t = await getTranslations({ locale, namespace: "og" });
    const data = await serverApiOrNull<TripDetails>(`/trips/${id}`, {
        locale,
        auth: false,
        revalidate: 300,
    });
    if (!data) {
        return ogImage({ badge: t("tripBadge"), title: t("title") });
    }

    const { trip } = data;
    const format = await getFormatter({ locale });
    return ogImage({
        badge: t("tripBadge"),
        title: `${trip.origin.label} → ${trip.dest.label}`,
        lines: [
            format.dateTime(new Date(trip.departure_at), {
                timeZone: "Europe/Moscow",
                day: "numeric",
                month: "long",
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
            }),
            format.number(trip.price, {
                style: "currency",
                currency: "RUB",
                maximumFractionDigits: 0,
            }),
        ],
    });
}
