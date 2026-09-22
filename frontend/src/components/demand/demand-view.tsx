"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Radar, UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { DateInput } from "@/components/date-input";
import { DayStrip } from "@/components/demand/day-strip";
import { FlowCard } from "@/components/demand/flow-card";
import { DemandMap } from "@/components/map/lazy";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Demand, DemandFlow, MyDemand } from "@/lib/types";

const PERIODS = ["1", "3", "7", "14"] as const;
const key = (flow: DemandFlow) => `${flow.from.slug}-${flow.to.slug}`;

/**
 * Карта спроса. Главный её смысл — не картинка, а ответ «куда ехать»:
 * направления отсортированы по нехватке мест, а из каждого можно сразу
 * перейти к попутчикам или к публикации поездки.
 */
export function DemandView({
    initialDate,
    initialDays,
}: {
    initialDate: string;
    initialDays: string;
}) {
    const t = useTranslations("demand");
    const f = useFormat();
    const me = useMe();
    const [date, setDate] = useState(initialDate);
    const [days, setDays] = useState(initialDays);
    const [scope, setScope] = useState<"deficit" | "all">("deficit");
    const [selected, setSelected] = useState<string | null>(null);

    // Сменили день, период или набор направлений — прежний выбор больше не о
    // том, что на экране: снимаем его, иначе карта остаётся приближённой к
    // направлению, которого в списке уже нет.
    function reset<T>(set: (value: T) => void) {
        return (value: T) => {
            setSelected(null);
            set(value);
        };
    }

    const { data, isFetching } = useQuery({
        queryKey: ["demand", date, days],
        queryFn: () => api<Demand>("/demand", { query: { date, days } }),
        // Прежние данные остаются на экране, пока едут новые: карта не мигает.
        placeholderData: keepPreviousData,
    });
    const mine = useQuery({
        queryKey: ["my-demand"],
        queryFn: () => api<{ items: MyDemand[] }>("/me/demand"),
        enabled: !!me.data,
        staleTime: 60_000,
    });

    const flows = useMemo(() => data?.flows ?? [], [data]);
    const deficits = useMemo(
        () =>
            flows
                .filter((flow) => flow.demand > flow.supply)
                .sort(
                    (a, b) =>
                        b.demand - b.supply - (a.demand - a.supply) ||
                        b.demand - a.demand,
                ),
        [flows],
    );
    // Дефицит — вид по умолчанию: остальное водителю не повод ехать. Если
    // нехватки нет вовсе, показываем всё, а не пустой экран.
    const shown = scope === "deficit" && deficits.length ? deficits : flows;
    const index = shown.findIndex((flow) => key(flow) === selected);
    const waiting = (mine.data?.items ?? []).filter((trip) => trip.waiting > 0);
    const seats = flows.reduce((sum, flow) => sum + flow.demand, 0);

    return (
        <div className="flex flex-1 flex-col lg:grid lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:flex-none lg:grid-cols-[minmax(0,28rem)_1fr] lg:grid-rows-[auto_minmax(0,1fr)]">
            <section className="flex min-w-0 flex-col gap-4 border-b border-border/60 p-4 lg:col-start-1 lg:row-start-1 lg:border-r">
                <div className="flex flex-col gap-1.5">
                    <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                        <Radar className="size-5 text-brand" />
                        {t("title")}
                    </h1>
                    <p className="text-sm text-muted-foreground">{t("lead")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <DateInput
                        value={date}
                        onChange={reset(setDate)}
                        className="h-9 w-40"
                    />
                    <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={days}
                        onValueChange={(v) => v && reset(setDays)(v)}
                    >
                        {PERIODS.map((v) => (
                            <ToggleGroupItem key={v} value={v}>
                                {t(`period.${v}`)}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                </div>
                {data && (
                    <DayStrip
                        days={data.days}
                        date={date}
                        span={Number(days)}
                        onPick={reset(setDate)}
                    />
                )}
            </section>

            <div className="relative h-[45dvh] min-h-72 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-auto">
                <DemandMap
                    hexes={data?.hexagons ?? []}
                    flows={shown}
                    selected={index < 0 ? null : index}
                    onSelect={(i) =>
                        setSelected(i === null ? null : key(shown[i]))
                    }
                />
                <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1 rounded-xl border border-border/60 bg-background/85 p-2.5 text-[11px] text-muted-foreground shadow-sm backdrop-blur lg:top-auto lg:bottom-3">
                    <span className="flex items-center gap-1.5">
                        <span className="h-1 w-5 rounded bg-destructive" />
                        {t("deficit")}
                    </span>
                    <span className="flex items-center gap-1.5">
                        <span className="h-1 w-5 rounded bg-success" />
                        {t("enough")}
                    </span>
                    {/* На телефоне карта маленькая: оставляем только цвета. */}
                    <span className="hidden items-center gap-1.5 sm:flex">
                        <span className="size-3 rounded-sm bg-brand/60" />
                        {t("fromHere")}
                    </span>
                    <span className="flex items-center gap-1.5">
                        <span className="h-0 w-5 border-t border-dashed border-brand" />
                        {t("legendArea")}
                    </span>
                    <span className="hidden sm:block">{t("legendWidth")}</span>
                </div>
            </div>

            <div className="flex min-h-0 flex-col gap-3 p-4 lg:col-start-1 lg:row-start-2 lg:overflow-y-auto lg:border-r lg:border-border/60">
                {waiting.length > 0 && (
                    <section className="flex flex-col gap-2 rounded-xl border border-brand/30 bg-brand/5 p-3">
                        <h2 className="flex items-center gap-2 text-sm font-medium">
                            <UsersRound className="size-4 text-brand" />
                            {t("mineTitle")}
                        </h2>
                        {waiting.map((trip) => (
                            <Link
                                key={trip.trip_id}
                                href={`/trips/${trip.trip_id}`}
                                className="flex items-center justify-between gap-2 text-sm hover:underline"
                            >
                                <span className="min-w-0 truncate">
                                    {trip.origin_label} → {trip.dest_label}
                                    <span className="text-muted-foreground">
                                        {" · "}
                                        {f.relativeDay(trip.departure_at)}
                                    </span>
                                </span>
                                <Badge className="shrink-0">
                                    {t("mineWaiting", { count: trip.waiting })}
                                </Badge>
                            </Link>
                        ))}
                    </section>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-muted-foreground">
                        {t("summary", {
                            seats: f.seats(seats),
                            directions: flows.length,
                        })}
                    </p>
                    <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={scope}
                        onValueChange={(v) =>
                            v && reset(setScope)(v as "deficit" | "all")
                        }
                    >
                        <ToggleGroupItem value="deficit">
                            {t("onlyDeficit", { count: deficits.length })}
                        </ToggleGroupItem>
                        <ToggleGroupItem value="all">
                            {t("allDirections")}
                        </ToggleGroupItem>
                    </ToggleGroup>
                </div>

                {scope === "deficit" &&
                    !deficits.length &&
                    flows.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                            {t("noDeficit")}
                        </p>
                    )}

                {isFetching && !data ? (
                    <div className="flex flex-col gap-2">
                        {[0, 1, 2, 3].map((i) => (
                            <Skeleton key={i} className="h-20 rounded-xl" />
                        ))}
                    </div>
                ) : flows.length === 0 ? (
                    <Empty>
                        <EmptyTitle>{t("empty")}</EmptyTitle>
                        <EmptyDescription>{t("emptyHint")}</EmptyDescription>
                    </Empty>
                ) : (
                    <ol className="flex flex-col gap-2">
                        {shown.slice(0, 25).map((flow, i) => (
                            <FlowCard
                                key={key(flow)}
                                flow={flow}
                                date={date}
                                active={i === index}
                                onSelect={() =>
                                    setSelected(i === index ? null : key(flow))
                                }
                            />
                        ))}
                    </ol>
                )}

                {flows.length > 0 && (
                    <section className="flex flex-col gap-1.5 pt-2">
                        <h2 className="text-xs font-medium text-muted-foreground">
                            {t("allTitle")}
                        </h2>
                        {/* Ссылки на все направления, а не только на видимые в
                            списке: это и быстрый переход, и перелинковка
                            посадочных страниц. */}
                        <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            {flows.slice(0, 25).map((flow) => (
                                <Link
                                    key={key(flow)}
                                    href={`/routes/${flow.from.slug}/${flow.to.slug}`}
                                    className="hover:text-foreground hover:underline"
                                >
                                    {flow.from.name} — {flow.to.name}
                                </Link>
                            ))}
                        </p>
                    </section>
                )}

                <Button asChild variant="outline" className="mt-auto">
                    <Link href="/offer?as=driver">{t("offer")}</Link>
                </Button>
            </div>
        </div>
    );
}
