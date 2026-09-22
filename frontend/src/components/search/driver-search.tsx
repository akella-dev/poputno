"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { LogIn, UsersRound } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { RequestsMap } from "@/components/map/lazy";
import { SearchForm } from "@/components/search-form";
import { RequestCard } from "@/components/search/request-card";
import { SearchRoleSwitch } from "@/components/search/search-role-switch";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link, usePathname } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import {
    apiQuery,
    fromSearchParams,
    toSearchParams,
    type SearchQuery,
} from "@/lib/search-params";
import { useMe } from "@/lib/session";
import type { RequestOffer, RequestSearchResult, Trip } from "@/lib/types";

type Sort = "fit" | "time" | "price";

/**
 * Обратная сторона поиска: водитель смотрит, кого подобрал бы по дороге.
 * Поездки может ещё не быть — маршрут строится начерно, поэтому здесь не крюк,
 * а отклонение от маршрута и оценка компенсации.
 */
export function DriverSearch({
    hint,
    footer,
}: {
    hint?: ReactNode;
    footer?: ReactNode;
}) {
    const t = useTranslations("driverSearch");
    const tr = useTranslations("request");
    const f = useFormat();
    const errorText = useErrorText();
    const params = useSearchParams();
    const pathname = usePathname();
    const { data: me } = useMe();
    const [sort, setSort] = useState<Sort>("fit");
    const [selected, setSelected] = useState<number | null>(0);

    const initial = useMemo(
        () => fromSearchParams(new URLSearchParams(params.toString())),
        [params],
    );
    const query = initial.from && initial.to ? (initial as SearchQuery) : null;

    const search = useQuery({
        queryKey: ["requests-search", query && apiQuery(query), sort],
        queryFn: () =>
            api<RequestSearchResult>("/requests/search", {
                query: { ...apiQuery(query!), sort },
            }),
        enabled: !!query && !!me,
    });
    const trips = useQuery({
        queryKey: ["my-trips", "upcoming"],
        queryFn: () => api<{ items: Trip[] }>("/me/trips"),
        enabled: !!me,
    });

    const invite = useMutation({
        mutationFn: ({
            requestId,
            tripId,
        }: {
            requestId: string;
            tripId: string;
            name: string;
        }) =>
            api(`/requests/${requestId}/invite`, {
                method: "POST",
                body: { trip_id: tripId },
            }),
        onSuccess: (_, { name }) =>
            toast.success(t("invited"), {
                description: t("invitedText", { name }),
            }),
        onError: (e) => toast.error(errorText(e)),
    });

    const offers = search.data?.items ?? [];
    const route = search.data?.route;

    /**
     * Поездки, в которые этого попутчика есть смысл звать: мест хватает, а мимо
     * его точки водитель проезжает внутри окна пассажира. Точную проверку
     * всё равно делает сервер — здесь она нужна, чтобы не предлагать заведомо
     * невозможное приглашение.
     */
    function candidates(offer: RequestOffer): Trip[] {
        const from = Date.parse(offer.window_start);
        const to = Date.parse(offer.window_end);
        return (trips.data?.items ?? []).filter((trip) => {
            const pickupAt =
                Date.parse(trip.departure_at) + offer.pickup_s * 1000;
            return (
                trip.status === "published" &&
                trip.seats_free >= offer.seats &&
                pickupAt >= from &&
                pickupAt <= to
            );
        });
    }

    const createHref = query
        ? `/offer?${toSearchParams(query).toString()}&as=driver`
        : "/offer?as=driver";

    // Гостю тоже есть что рассказать: карточка входа объясняет, почему список
    // закрыт, а под ней — как это устроено со стороны водителя.
    if (!me) {
        return (
            <>
                <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-10">
                    <h1 className="text-3xl font-semibold tracking-tight">
                        {t("title")}
                    </h1>
                    {/* Формы у гостя нет, поэтому переключатель сам держит
                        рамку карточки — иначе он повис бы строкой в воздухе. */}
                    <SearchRoleSwitch className="mx-auto w-full max-w-2xl rounded-2xl border border-border/60 bg-card/50 p-2" />
                    <Empty className="mx-auto w-full max-w-2xl border border-dashed border-border/70">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <UsersRound />
                            </EmptyMedia>
                            <EmptyTitle>{t("signIn")}</EmptyTitle>
                            <EmptyDescription>
                                {t("signInText")}
                            </EmptyDescription>
                        </EmptyHeader>
                        <EmptyContent>
                            <Button asChild>
                                <Link
                                    href={`/login?next=${encodeURIComponent(`${pathname}?${params.toString()}`)}`}
                                >
                                    <LogIn data-icon="inline-start" />
                                    {tr("signIn")}
                                </Link>
                            </Button>
                        </EmptyContent>
                    </Empty>
                    {hint}
                </div>
                {footer}
            </>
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
                        role="driver"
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

    return (
        <div className="grid flex-1 lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:flex-none lg:grid-cols-[minmax(0,34rem)_1fr] lg:grid-rows-[minmax(0,1fr)]">
            <div className="flex min-h-0 min-w-0 flex-col border-r border-border/60">
                <div className="border-b border-border/60 p-3">
                    <SearchForm
                        key={params.toString()}
                        initial={query}
                        variant="sidebar"
                        role="driver"
                        roleSwitch={<SearchRoleSwitch />}
                    />
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="text-sm">
                            <span className="font-medium first-letter:uppercase">
                                {f.relativeDay(`${query.date}T12:00:00+03:00`)}
                            </span>
                            <span className="text-muted-foreground">
                                {" · "}
                                {search.isLoading
                                    ? t("found", { count: 0 })
                                    : t("found", { count: offers.length })}
                            </span>
                        </div>
                        <Tabs
                            value={sort}
                            onValueChange={(v) => setSort(v as Sort)}
                            className="max-w-full min-w-0"
                        >
                            {/* На узком экране три варианта не помещаются — строка прокручивается. */}
                            <TabsList
                                aria-label={t("sortLabel")}
                                className="max-w-full overflow-x-auto"
                            >
                                <TabsTrigger value="fit">
                                    {t("sort.fit")}
                                </TabsTrigger>
                                <TabsTrigger value="time">
                                    {t("sort.time")}
                                </TabsTrigger>
                                <TabsTrigger value="price">
                                    {t("sort.price")}
                                </TabsTrigger>
                            </TabsList>
                        </Tabs>
                    </div>

                    {search.isLoading &&
                        Array.from({ length: 3 }).map((_, i) => (
                            <Skeleton key={i} className="h-44 rounded-2xl" />
                        ))}

                    {offers.map((offer, i) => (
                        <RequestCard
                            key={offer.id}
                            offer={offer}
                            routeDistanceM={route?.distance_m ?? 0}
                            best={i === 0 && sort === "fit"}
                            active={selected === i}
                            trips={candidates(offer)}
                            createHref={createHref}
                            pending={
                                invite.isPending &&
                                invite.variables?.requestId === offer.id
                            }
                            onHover={() => setSelected(i)}
                            onInvite={(tripId) =>
                                invite.mutate({
                                    requestId: offer.id,
                                    tripId,
                                    name: offer.passenger.name,
                                })
                            }
                        />
                    ))}

                    {!search.isLoading && offers.length === 0 && (
                        <Empty className="border border-dashed border-border/70">
                            <EmptyHeader>
                                <EmptyMedia variant="icon">
                                    <UsersRound />
                                </EmptyMedia>
                                <EmptyTitle>{t("empty")}</EmptyTitle>
                                <EmptyDescription>
                                    {t("emptyText")}
                                </EmptyDescription>
                            </EmptyHeader>
                            <EmptyContent>
                                <Button asChild variant="outline">
                                    <Link href={createHref}>
                                        {t("createTrip")}
                                    </Link>
                                </Button>
                            </EmptyContent>
                        </Empty>
                    )}
                </div>
            </div>
            <div className="h-[60vh] lg:h-auto">
                <RequestsMap
                    from={query.from}
                    to={query.to}
                    polyline={route?.polyline}
                    offers={offers}
                    selected={selected}
                    onSelect={setSelected}
                />
            </div>
        </div>
    );
}
