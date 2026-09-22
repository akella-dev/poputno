"use client";

import {
    ArrowRight,
    CalendarSearch,
    Coins,
    MapPinned,
    Route,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Rating } from "@/components/rating";
import { SearchForm } from "@/components/search-form";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { dateKey, useFormat } from "@/lib/format";
import { toSearchParams } from "@/lib/search-params";
import type { Direction, DirectionPlace, Place } from "@/lib/types";

/** Город направления как место для поиска: те же поля, что у подсказки. */
function place(p: DirectionPlace): Place {
    return {
        id: `place:${p.slug}`,
        source: "place",
        label: p.name,
        sublabel: p.region ?? "",
        point: p.point,
        radius_m: p.radius_m,
    };
}

/**
 * Страница направления. Всё важное — в разметке с сервера: список ближайших
 * поездок, цены и ссылки на соседние направления. Карты здесь нет намеренно:
 * страницу открывают из поиска, и она должна появляться мгновенно.
 */
export function DirectionView({ direction }: { direction: Direction }) {
    const t = useTranslations("direction");
    const f = useFormat();
    const { from, to, trips, stats, related } = direction;
    const query = { from: place(from), to: place(to), seats: 1 };

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8">
            <header className="flex flex-col gap-4">
                <nav
                    aria-label="breadcrumb"
                    className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
                >
                    <Link href="/" className="hover:text-foreground">
                        {t("home")}
                    </Link>
                    <span>/</span>
                    <Link href="/search" className="hover:text-foreground">
                        {t("search")}
                    </Link>
                    <span>/</span>
                    <span className="text-foreground">
                        {from.name} — {to.name}
                    </span>
                </nav>
                <h1 className="flex flex-wrap items-center gap-2 text-3xl font-semibold tracking-tight">
                    {t("title", { from: from.name, to: to.name })}
                </h1>
                <p className="max-w-2xl text-muted-foreground">
                    {t("lead", { from: from.name, to: to.name })}
                </p>
                <div className="flex flex-wrap gap-2 text-sm">
                    {stats.trips > 0 && (
                        <Badge variant="secondary" className="gap-1.5">
                            <Route className="size-3.5" />
                            {t("statTrips", { count: stats.trips })}
                        </Badge>
                    )}
                    {stats.price !== null && (
                        <Badge variant="secondary" className="gap-1.5">
                            <Coins className="size-3.5" />
                            {t("statPrice", { price: f.price(stats.price) })}
                        </Badge>
                    )}
                    {stats.duration_s !== null && stats.distance_m !== null && (
                        <Badge variant="secondary" className="gap-1.5">
                            <MapPinned className="size-3.5" />
                            {t("statWay", {
                                distance: f.distance(stats.distance_m),
                                duration: f.duration(stats.duration_s),
                            })}
                        </Badge>
                    )}
                </div>
            </header>

            <SearchForm initial={query} className="max-w-3xl" />

            <section className="flex flex-col gap-3">
                <h2 className="text-xl font-semibold tracking-tight">
                    {t("nearest")}
                </h2>
                {trips.length === 0 && (
                    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-border/70 p-5">
                        <p className="text-sm text-muted-foreground">
                            {t("empty", { from: from.name, to: to.name })}
                        </p>
                        <Button asChild size="sm">
                            <Link
                                href={`/search?${toSearchParams({ ...query, date: dateKey() })}`}
                            >
                                <CalendarSearch data-icon="inline-start" />
                                {t("toSearch")}
                            </Link>
                        </Button>
                    </div>
                )}
                <ul className="flex flex-col gap-2">
                    {trips.map((trip) => (
                        <li key={trip.trip_id}>
                            <Link
                                href={`/trips/${trip.trip_id}?${toSearchParams({
                                    ...query,
                                    date: dateKey(new Date(trip.departure_at)),
                                })}`}
                                className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border/60 bg-card/50 p-4 transition-colors hover:border-brand/40 hover:bg-card"
                            >
                                <span className="flex min-w-40 flex-col">
                                    <span className="text-sm font-medium first-letter:uppercase">
                                        {f.relativeDay(trip.departure_at)}
                                    </span>
                                    <span className="text-lg font-semibold tabular-nums">
                                        {f.time(trip.departure_at)} →{" "}
                                        {f.time(trip.arrival_at)}
                                    </span>
                                </span>
                                <span className="flex items-center gap-2 text-sm">
                                    <UserAvatar
                                        name={trip.driver.name}
                                        seed={trip.driver.avatar_seed}
                                        src={trip.driver.avatar_url}
                                        size="sm"
                                    />
                                    {trip.driver.name}
                                    <Rating value={trip.driver.rating} />
                                    <span className="hidden text-xs text-muted-foreground sm:inline">
                                        · {trip.car.brand} {trip.car.model}
                                    </span>
                                </span>
                                <span className="ml-auto flex items-center gap-3">
                                    <span className="text-xs text-muted-foreground">
                                        {f.seats(trip.seats_free)}
                                    </span>
                                    <span className="text-lg font-semibold tabular-nums">
                                        ≈ {f.price(trip.price)}
                                    </span>
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
                {trips.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                        {t("priceNote")}
                    </p>
                )}
            </section>

            <section className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card/40 p-5">
                <h2 className="text-lg font-medium">
                    {t("aboutTitle", { from: from.name, to: to.name })}
                </h2>
                <p className="text-sm text-pretty text-muted-foreground">
                    {t("aboutRoute", { from: from.name, to: to.name })}
                </p>
                <p className="text-sm text-pretty text-muted-foreground">
                    {t("aboutPrice")}
                </p>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-medium">{t("otherTitle")}</h2>
                <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/routes/${to.slug}/${from.slug}`}>
                            {to.name} <ArrowRight className="size-3.5" />{" "}
                            {from.name}
                        </Link>
                    </Button>
                    {related.map((r) => (
                        <Button key={r.slug} asChild variant="ghost" size="sm">
                            <Link href={`/routes/${from.slug}/${r.slug}`}>
                                {from.name} <ArrowRight className="size-3.5" />{" "}
                                {r.name}
                            </Link>
                        </Button>
                    ))}
                </div>
            </section>
        </div>
    );
}
