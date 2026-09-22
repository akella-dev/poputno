"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { Overview } from "@/lib/types";

/**
 * Ближайшие поездки сети: те же данные, что рисуют карту в шапке, — они уже
 * пришли с сервера, поэтому список есть в HTML сразу. С главной видно живую
 * сеть, а не только обещания, и каждая карточка ведёт в саму поездку.
 */
export function UpcomingTrips() {
    const t = useTranslations("home");
    const f = useFormat();
    const { data } = useQuery({
        queryKey: ["overview"],
        queryFn: () => api<Overview>("/overview"),
        staleTime: 60_000,
    });
    const trips = (data?.trips ?? []).slice(0, 8);
    if (trips.length === 0) return null;

    return (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {trips.map((trip) => (
                <li key={trip.id}>
                    <Link
                        href={`/trips/${trip.id}`}
                        className="group flex h-full flex-col gap-3 rounded-2xl border border-border/60 bg-card/50 p-4 transition-colors hover:border-brand/40 hover:bg-card"
                    >
                        <span className="flex items-center gap-2 font-medium">
                            <span className="min-w-0 truncate">
                                {trip.from}
                            </span>
                            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                            <span className="min-w-0 truncate">{trip.to}</span>
                        </span>
                        <span className="text-sm text-muted-foreground first-letter:uppercase">
                            {f.relativeDay(trip.departure_at)},{" "}
                            {f.time(trip.departure_at)}
                        </span>
                        <span className="mt-auto flex items-baseline gap-2">
                            <span className="font-semibold tabular-nums">
                                {f.price(trip.price)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                                {t("upcomingSeats", { count: trip.seats_free })}
                            </span>
                        </span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
