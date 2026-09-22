import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";

import { DirectionView } from "@/components/direction-view";
import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { routing } from "@/i18n/routing";
import { asLocale, localizedPath, seo, SITE_URL } from "@/i18n/seo";
import { api } from "@/lib/api";
import { serverApiOrNull } from "@/lib/server/api";
import type { Direction, PopularDirection } from "@/lib/types";

// Список поездок меняется не каждую секунду: страницу можно держать в кэше
// пять минут — для поисковика и первого экрана этого достаточно.
const getDirection = cache((from: string, to: string, locale: string) =>
    serverApiOrNull<Direction>(`/directions/${from}/${to}`, {
        auth: false,
        locale,
        revalidate: 300,
    }),
);

// Готовые HTML популярных направлений — сразу после сборки; остальные
// собираются по первому запросу и тоже попадают в кэш.
export const revalidate = 300;

export async function generateStaticParams() {
    const { items } = await api<{ items: PopularDirection[] }>("/directions", {
        locale: routing.defaultLocale,
        query: { limit: 50 },
        revalidate,
    }).catch(() => ({ items: [] as PopularDirection[] }));

    return items.flatMap((d) =>
        routing.locales.map((locale) => ({
            locale,
            from: d.from.slug,
            to: d.to.slug,
        })),
    );
}

export async function generateMetadata({
    params,
}: PageProps<"/[locale]/routes/[from]/[to]">): Promise<Metadata> {
    const { locale: raw, from, to } = await params;
    const locale = asLocale(raw);
    const direction = await getDirection(from, to, locale);
    const t = await getTranslations({ locale, namespace: "direction" });
    const brand = await getTranslations({ locale, namespace: "brand" });
    if (!direction)
        return { title: t("notFound"), robots: { index: false, follow: true } };

    const names = { from: direction.from.name, to: direction.to.name };
    return seo({
        locale,
        title: t("metaTitle", names),
        description:
            direction.stats.trips > 0 && direction.stats.price !== null
                ? t("metaDescription", {
                      ...names,
                      count: direction.stats.trips,
                      price: direction.stats.price,
                  })
                : t("metaDescriptionEmpty", names),
        path: `/routes/${from}/${to}`,
        imagePath: `/routes/${from}/${to}`,
        // Направление без поездок — тонкая страница: пусть не попадает в индекс,
        // но ссылки с неё поисковик пройдёт.
        index: direction.stats.trips > 0,
        siteName: brand("name"),
    });
}

export default async function DirectionPage({
    params,
}: PageProps<"/[locale]/routes/[from]/[to]">) {
    const { locale: raw, from, to } = await params;
    const locale = asLocale(raw);
    const direction = await getDirection(from, to, locale);
    if (!direction) notFound();

    const t = await getTranslations({ locale, namespace: "direction" });
    const url = SITE_URL + localizedPath(`/routes/${from}/${to}`, locale);

    return (
        <>
            <JsonLd
                data={{
                    "@context": "https://schema.org",
                    "@graph": [
                        {
                            "@type": "BreadcrumbList",
                            itemListElement: [
                                {
                                    "@type": "ListItem",
                                    position: 1,
                                    name: t("home"),
                                    item: SITE_URL + localizedPath("/", locale),
                                },
                                {
                                    "@type": "ListItem",
                                    position: 2,
                                    name: t("search"),
                                    item:
                                        SITE_URL +
                                        localizedPath("/search", locale),
                                },
                                {
                                    "@type": "ListItem",
                                    position: 3,
                                    name: `${direction.from.name} — ${direction.to.name}`,
                                    item: url,
                                },
                            ],
                        },
                        {
                            "@type": "ItemList",
                            name: t("metaTitle", {
                                from: direction.from.name,
                                to: direction.to.name,
                            }),
                            numberOfItems: direction.trips.length,
                            itemListElement: direction.trips.map((trip, i) => ({
                                "@type": "ListItem",
                                position: i + 1,
                                item: {
                                    "@type": "Trip",
                                    name: `${direction.from.name} — ${direction.to.name}`,
                                    departureTime: trip.departure_at,
                                    arrivalTime: trip.arrival_at,
                                    url: `${SITE_URL}${localizedPath(`/trips/${trip.trip_id}`, locale)}`,
                                    offers: {
                                        "@type": "Offer",
                                        price: trip.price,
                                        priceCurrency: "RUB",
                                        availability:
                                            trip.seats_free > 0
                                                ? "https://schema.org/InStock"
                                                : "https://schema.org/SoldOut",
                                    },
                                },
                            })),
                        },
                    ],
                }}
            />
            <DirectionView direction={direction} />
            <SiteFooter />
        </>
    );
}
