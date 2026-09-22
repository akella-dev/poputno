import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Suspense } from "react";

import { JsonLd } from "@/components/json-ld";
import { TripView } from "@/components/trip/trip-view";
import { asLocale, localizedPath, seo, SITE_URL } from "@/i18n/seo";
import { serverApiOrNull } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import { getMe } from "@/lib/server/session";
import { tripEnds, tripQuery } from "@/lib/search-params";
import type { TripDetails } from "@/lib/types";

/** Один запрос на рендер: его делят метаданные и сама страница. */
const getTrip = cache(
    (id: string, search: string, locale: string): Promise<TripDetails | null> =>
        serverApiOrNull<TripDetails>(`/trips/${id}`, {
            locale,
            query: tripQuery(tripEnds(new URLSearchParams(search))),
        }),
);

/** Строка запроса ровно та же, что увидит браузер: с ней совпадёт ключ кэша. */
async function searchOf(
    searchParams: Promise<Record<string, string | string[] | undefined>>,
): Promise<string> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
        if (typeof value === "string") params.set(key, value);
    }
    return params.toString();
}

export async function generateMetadata({
    params,
    searchParams,
}: PageProps<"/[locale]/trips/[id]">): Promise<Metadata> {
    const { locale: raw, id } = await params;
    const locale = asLocale(raw);
    const t = await getTranslations({ locale, namespace: "trip" });
    const brand = await getTranslations({ locale, namespace: "brand" });
    const data = await getTrip(id, await searchOf(searchParams), locale);
    if (!data)
        return { title: t("notFound"), robots: { index: false, follow: true } };

    const { trip } = data;
    const format = await getFormatter({ locale });
    const departure = new Date(trip.departure_at);
    const when = format.dateTime(departure, {
        timeZone: "Europe/Moscow",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    });

    return seo({
        locale,
        title: t("metaTitle", {
            from: trip.origin.label,
            to: trip.dest.label,
            when,
        }),
        description: t("metaDescription", {
            from: trip.origin.label,
            to: trip.dest.label,
            when,
            price: trip.price,
            seats: trip.seats_free,
        }),
        // Канонический адрес — без параметров поиска: с ними это та же страница.
        path: `/trips/${id}`,
        imagePath: `/trips/${id}`,
        // Прошедшие и отменённые поездки в индексе не нужны — они уже неактуальны.
        index: trip.status === "published" && departure.getTime() > Date.now(),
        siteName: brand("name"),
    });
}

export default async function TripPage({
    params,
    searchParams,
}: PageProps<"/[locale]/trips/[id]">) {
    const { locale: raw, id } = await params;
    const locale = asLocale(raw);
    const search = await searchOf(searchParams);
    // Поездка — публичная страница, но для участника ответ другой (бронь,
    // панель водителя): грузим уже от его имени, чтобы не мигало.
    const [data, me] = await Promise.all([
        getTrip(id, search, locale),
        getMe(),
    ]);
    if (!data) notFound();

    const { trip } = data;
    const t = await getTranslations({ locale, namespace: "trip" });
    const url = SITE_URL + localizedPath(`/trips/${id}`, locale);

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
                                    name: t("toSearch"),
                                    item:
                                        SITE_URL +
                                        localizedPath("/search", locale),
                                },
                                {
                                    "@type": "ListItem",
                                    position: 3,
                                    name: `${trip.origin.label} — ${trip.dest.label}`,
                                    item: url,
                                },
                            ],
                        },
                        {
                            "@type": "Trip",
                            name: `${trip.origin.label} — ${trip.dest.label}`,
                            url,
                            departureTime: trip.departure_at,
                            arrivalTime: trip.arrival_at,
                            provider: {
                                "@type": "Person",
                                name: trip.driver.name,
                            },
                            itinerary: [
                                { "@type": "Place", name: trip.origin.label },
                                { "@type": "Place", name: trip.dest.label },
                            ],
                            offers: {
                                "@type": "Offer",
                                price: trip.price,
                                priceCurrency: "RUB",
                                availability:
                                    trip.seats_free > 0
                                        ? "https://schema.org/InStock"
                                        : "https://schema.org/SoldOut",
                                url,
                            },
                        },
                    ],
                }}
            />
            <Prefetched
                data={[
                    [["me"], me],
                    // Ключ ровно как у клиента: без точек пассажира — null.
                    [
                        [
                            "trip",
                            id,
                            tripEnds(new URLSearchParams(search))
                                ? search
                                : null,
                            me?.id,
                        ],
                        data,
                    ],
                ]}
            >
                <Suspense>
                    <TripView id={id} />
                </Suspense>
            </Prefetched>
        </>
    );
}
