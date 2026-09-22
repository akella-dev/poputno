"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarSearch, GitBranch, SearchX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";

import { SearchForm } from "@/components/search-form";
import { DriverSearch } from "@/components/search/driver-search";
import { JourneyCard } from "@/components/search/journey-card";
import { MatchCard } from "@/components/search/match-card";
import { RequestDialog } from "@/components/search/request-dialog";
import {
    searchRole,
    SearchRoleSwitch,
} from "@/components/search/search-role-switch";
import { SearchMap } from "@/components/map/lazy";
import { Button } from "@/components/ui/button";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { dateKey, useFormat } from "@/lib/format";
import {
    apiQuery,
    fromSearchParams,
    toSearchParams,
    type SearchQuery,
} from "@/lib/search-params";
import type { Journey, Match } from "@/lib/types";
import { cn } from "@/lib/utils";

type Selection =
    | { kind: "match"; index: number }
    | { kind: "journey"; index: number }
    | null;

/**
 * Одна страница с двух сторон: попутчик ищет машину, водитель — попутчиков.
 * Роль живёт в адресе, поэтому каждый режим открывается по ссылке.
 */
export function SearchView({
    hint,
    footer,
}: {
    hint?: ReactNode;
    footer?: ReactNode;
}) {
    const params = useSearchParams();
    const role = searchRole(new URLSearchParams(params.toString()));
    return role === "driver" ? (
        <DriverSearch hint={hint} footer={footer} />
    ) : (
        <PassengerSearch hint={hint} footer={footer} />
    );
}

function PassengerSearch({
    hint,
    footer,
}: {
    hint?: ReactNode;
    footer?: ReactNode;
}) {
    const t = useTranslations("search");
    const f = useFormat();
    const params = useSearchParams();
    const router = useRouter();
    const initial = useMemo(
        () => fromSearchParams(new URLSearchParams(params.toString())),
        [params],
    );
    const query = initial.from && initial.to ? (initial as SearchQuery) : null;
    const [selection, setSelection] = useState<Selection>({
        kind: "match",
        index: 0,
    });

    const direct = useQuery({
        queryKey: ["search", query && apiQuery(query)],
        queryFn: () =>
            api<{ items: Match[] }>("/search", { query: apiQuery(query!) }),
        enabled: !!query,
    });
    const directIds = direct.data?.items.map((m) => m.trip_id).join(",") ?? "";
    const transfers = useQuery({
        queryKey: ["transfers", query && apiQuery(query), directIds],
        queryFn: () =>
            api<{ items: Journey[] }>("/search/transfers", {
                query: { ...apiQuery(query!), exclude: directIds },
            }),
        enabled: !!query && direct.isSuccess,
    });

    const matches = direct.data?.items ?? [];
    const journeys = transfers.data?.items ?? [];

    function openMatch(m: Match) {
        if (!query) return;
        const p = toSearchParams(query);
        router.push(`/trips/${m.trip_id}?${p.toString()}`);
    }

    function openLeg(journey: Journey, index: number) {
        const leg = journey.legs[index];
        const p = new URLSearchParams({
            from: `${leg.pickup.point.lat},${leg.pickup.point.lon}`,
            to: `${leg.dropoff.point.lat},${leg.dropoff.point.lon}`,
            from_label: index === 0 ? query!.from.label : leg.pickup.label,
            to_label:
                index === journey.legs.length - 1
                    ? query!.to.label
                    : leg.dropoff.label,
            from_radius: String(
                index === 0 ? (query!.from.radius_m ?? 1200) : 1200,
            ),
            to_radius: String(
                index === journey.legs.length - 1
                    ? (query!.to.radius_m ?? 1200)
                    : 1200,
            ),
            seats: String(query!.seats),
            date: query!.date,
        });
        router.push(`/trips/${leg.trip_id}?${p.toString()}`);
    }

    function shiftDate(days: number) {
        if (!query) return;
        const d = new Date(`${query.date}T12:00:00+03:00`);
        d.setDate(d.getDate() + days);
        router.push(
            `/search?${toSearchParams({ ...query, date: dateKey(d) })}`,
        );
    }

    if (!query) {
        return (
            <>
                <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-10">
                    <h1 className="text-3xl font-semibold tracking-tight">
                        {t("title")}
                    </h1>
                    <SearchForm
                        roleSwitch={
                            <SearchRoleSwitch className="sm:max-w-md" />
                        }
                    />
                    <p className="text-sm text-muted-foreground">
                        {t("intro")}
                    </p>
                    {hint}
                </div>
                {footer}
            </>
        );
    }

    const loading = direct.isLoading;
    const today = dateKey();

    return (
        <div className="grid flex-1 lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:flex-none lg:grid-cols-[minmax(0,34rem)_1fr] lg:grid-rows-[minmax(0,1fr)]">
            <div className="flex min-h-0 min-w-0 flex-col border-r border-border/60">
                <div className="border-b border-border/60 p-3">
                    <SearchForm
                        key={params.toString()}
                        initial={query}
                        variant="sidebar"
                        roleSwitch={<SearchRoleSwitch />}
                    />
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                    <div className="flex items-center justify-between gap-2 px-1">
                        <div className="text-sm">
                            <span className="font-medium first-letter:uppercase">
                                {f.relativeDay(`${query.date}T12:00:00+03:00`)}
                            </span>
                            <span className="text-muted-foreground">
                                {" "}
                                ·{" "}
                                {loading
                                    ? t("searching")
                                    : t("direct", { count: matches.length })}
                            </span>
                        </div>
                        <div className="flex gap-1">
                            <Button
                                variant="ghost"
                                size="xs"
                                disabled={query.date <= today}
                                onClick={() => shiftDate(-1)}
                            >
                                ← {t("day")}
                            </Button>
                            <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => shiftDate(1)}
                            >
                                {t("day")} →
                            </Button>
                        </div>
                    </div>

                    {loading &&
                        Array.from({ length: 3 }).map((_, i) => (
                            <Skeleton key={i} className="h-48 rounded-2xl" />
                        ))}

                    {matches.map((m, i) => (
                        <MatchCard
                            key={m.trip_id}
                            match={m}
                            active={
                                selection?.kind === "match" &&
                                selection.index === i
                            }
                            onHover={() =>
                                setSelection({ kind: "match", index: i })
                            }
                            onClick={() => openMatch(m)}
                        />
                    ))}

                    {!loading && matches.length === 0 && (
                        <Empty className="border border-dashed border-border/70">
                            <EmptyHeader>
                                <EmptyMedia variant="icon">
                                    <SearchX />
                                </EmptyMedia>
                                <EmptyTitle>{t("emptyTitle")}</EmptyTitle>
                                <EmptyDescription>
                                    {t("emptyText")}
                                </EmptyDescription>
                            </EmptyHeader>
                            <EmptyContent className="flex-row justify-center">
                                <RequestDialog query={query} />
                                <Button
                                    variant="ghost"
                                    onClick={() => shiftDate(1)}
                                >
                                    <CalendarSearch data-icon="inline-start" />
                                    {t("nextDay")}
                                </Button>
                            </EmptyContent>
                        </Empty>
                    )}

                    {(transfers.isLoading || journeys.length > 0) && (
                        <div className="mt-2 flex items-center gap-2 px-1 text-sm font-medium">
                            <GitBranch className="size-4 text-brand-3" />
                            {t("withTransfer")}
                            {transfers.isLoading && (
                                <span className="text-xs font-normal text-muted-foreground">
                                    {t("joining")}
                                </span>
                            )}
                        </div>
                    )}
                    {transfers.isLoading && (
                        <Skeleton className="h-40 rounded-2xl" />
                    )}
                    {journeys.map((j, i) => (
                        <JourneyCard
                            key={j.legs.map((l) => l.trip_id).join("-")}
                            journey={j}
                            active={
                                selection?.kind === "journey" &&
                                selection.index === i
                            }
                            onHover={() =>
                                setSelection({ kind: "journey", index: i })
                            }
                            onOpenLeg={(leg) => openLeg(j, leg)}
                        />
                    ))}

                    {matches.length > 0 && (
                        <div
                            className={cn(
                                "mt-2 flex items-center justify-between gap-3 rounded-2xl border border-dashed border-border/70 p-4 text-sm",
                            )}
                        >
                            <span className="text-muted-foreground">
                                {t("requestHint")}
                            </span>
                            <RequestDialog
                                query={query}
                                trigger={
                                    <Button variant="outline" size="sm">
                                        {t("request")}
                                    </Button>
                                }
                            />
                        </div>
                    )}
                </div>
            </div>
            <div className="h-[60vh] lg:h-auto">
                <SearchMap
                    from={query.from}
                    to={query.to}
                    matches={matches}
                    journeys={journeys}
                    selection={selection}
                />
            </div>
        </div>
    );
}
