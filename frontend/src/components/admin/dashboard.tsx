"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Area, Bars, Funnel } from "@/components/admin/chart";
import { Panel, StatCard } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { AdminOverview } from "@/lib/types";
import { cn } from "@/lib/utils";

const CARDS = [
    "users",
    "trips",
    "bookings",
    "requests",
    "messages",
    "reviews",
] as const;
const METRICS = ["users", "trips", "bookings", "messages"] as const;
const LIVE = [
    "online",
    "in_progress",
    "published",
    "pending",
    "open_requests",
    "sos",
    "blocked",
] as const;

/** Сводка: цифры сервиса, нагрузка и то, что происходит прямо сейчас. */
export function Dashboard() {
    const t = useTranslations("admin.dashboard");
    const f = useFormat();
    const [metric, setMetric] = useState<(typeof METRICS)[number]>("trips");

    const { data, isLoading } = useQuery({
        queryKey: ["admin", "overview"],
        queryFn: () => api<AdminOverview>("/admin/overview"),
        // Живые счётчики: страницу держат открытой на втором мониторе.
        refetchInterval: 30_000,
    });

    if (isLoading || !data) {
        return (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-28 rounded-2xl" />
                ))}
            </div>
        );
    }

    const series = data.series;
    const first = data.funnel.steps[0]?.count ?? 0;

    return (
        <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {CARDS.map((key) => (
                    <StatCard
                        key={key}
                        title={t(`cards.${key}`)}
                        data={data.cards[key]}
                        series={
                            key === "requests" || key === "reviews"
                                ? undefined
                                : series.map((d) => d[key])
                        }
                    />
                ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
                <Panel
                    title={t("activity")}
                    hint={t("days", { count: data.days })}
                    action={
                        <div className="flex flex-wrap gap-1">
                            {METRICS.map((key) => (
                                <Button
                                    key={key}
                                    size="xs"
                                    variant={
                                        metric === key ? "secondary" : "ghost"
                                    }
                                    onClick={() => setMetric(key)}
                                >
                                    {t(`cards.${key}`)}
                                </Button>
                            ))}
                        </div>
                    }
                >
                    <Area
                        className="flex-1"
                        data={series.map((d) => ({
                            label: f.day(d.date),
                            value: d[metric],
                        }))}
                        format={f.number}
                    />
                </Panel>

                <Panel title={t("live")}>
                    {/* Строки делят высоту поровну: соседний график выше, и
                        список тянется вместе с ним, а не бросает пустоту. */}
                    <dl className="flex flex-1 flex-col text-sm">
                        {LIVE.map((key) => (
                            <div
                                key={key}
                                className="flex flex-1 items-center justify-between gap-2 border-b border-border/40 py-1.5 last:border-0"
                            >
                                <dt className="truncate text-muted-foreground">
                                    {t(`liveItems.${key}`)}
                                </dt>
                                <dd
                                    className={cn(
                                        "font-medium tabular-nums",
                                        (key === "sos" || key === "blocked") &&
                                            data.live[key] > 0 &&
                                            "text-destructive",
                                    )}
                                >
                                    {f.number(data.live[key] ?? 0)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
                <Panel
                    title={t("funnel")}
                    hint={`${t("funnelHint")} ${t("funnelSince", {
                        date: f.day(data.funnel.since),
                    })}`}
                >
                    <Funnel
                        className="flex-1"
                        steps={data.funnel.steps.map((s) => ({
                            // Шаги воронки задаёт сервер — ключ проверяем не типом, а составом ответа.
                            label: t(
                                `funnelSteps.${s.step}` as Parameters<
                                    typeof t
                                >[0],
                            ),
                            value: s.count,
                        }))}
                        format={f.number}
                    />
                    {first > 0 && (
                        <p className="text-xs text-muted-foreground">
                            {t("conversion", {
                                value: Math.round(
                                    ((data.funnel.steps[3]?.count ?? 0) /
                                        first) *
                                        100,
                                ),
                            })}
                        </p>
                    )}
                </Panel>

                <Panel
                    title={t("traffic")}
                    hint={t("trafficHint")}
                    action={
                        <span className="text-xs text-muted-foreground">
                            {t("p95", {
                                value: Math.max(
                                    0,
                                    ...data.traffic.hours.map((h) => h.p95),
                                ),
                            })}
                        </span>
                    }
                >
                    {data.traffic.hours.length > 0 ? (
                        <Bars
                            className="flex-1"
                            data={data.traffic.hours.map((h) => ({
                                label: f.time(h.at),
                                value: h.count,
                                extra: h.errors,
                            }))}
                            extraLabel={t("errorsTop")}
                            format={f.number}
                        />
                    ) : (
                        <p className="my-auto text-center text-sm text-muted-foreground">
                            {t("empty")}
                        </p>
                    )}
                </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
                <Panel title={t("directions")}>
                    <TopList
                        items={data.directions.map((d) => ({
                            key: `${d.from}-${d.to}`,
                            label: `${d.from} → ${d.to}`,
                            value: f.number(d.count),
                        }))}
                    />
                </Panel>

                <Panel title={t("slow")}>
                    <TopList
                        mono
                        items={data.traffic.slow.map((s) => ({
                            key: s.path,
                            label: s.path,
                            value: t("ms", { value: s.p95 }),
                        }))}
                    />
                </Panel>

                {/* Счётчики журнала и частые ошибки — в одной карточке: порознь
                    обе были в треть заполнены, а речь об одном и том же. */}
                <Panel title={t("errorsTop")}>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>
                            {t("logsRows", { value: f.number(data.logs.rows) })}
                        </span>
                        <span
                            className={cn(
                                data.logs.errors_day > 0 && "text-destructive",
                            )}
                        >
                            {t("logsErrors", {
                                value: f.number(data.logs.errors_day),
                            })}
                        </span>
                        <span>{t("logsSize", { value: data.logs.size })}</span>
                    </div>
                    {data.traffic.errors.length === 0 ? (
                        <p className="my-auto text-center text-sm text-muted-foreground">
                            {t("empty")}
                        </p>
                    ) : (
                        <TopList
                            items={data.traffic.errors.map((e) => ({
                                key: e.message,
                                label: e.message,
                                value: f.number(e.count),
                            }))}
                        />
                    )}
                    <Button
                        asChild
                        size="sm"
                        variant="ghost"
                        className="mt-auto self-start"
                    >
                        <Link href="/admin/logs?level=400">{t("logs")}</Link>
                    </Button>
                </Panel>
            </div>

            <Panel title={t("auditTop")}>
                {data.audit.length === 0 ? (
                    <p className="my-auto text-center text-sm text-muted-foreground">
                        {t("empty")}
                    </p>
                ) : (
                    // Во всю ширину и в несколько колонок: список короткий, а
                    // строка в полэкрана оставляла половину карточки пустой.
                    // Нижняя черта — у списка: последняя строка неполная, и
                    // подчёркивания строк обрывались на середине карточки.
                    <ul className="grid gap-x-8 border-b border-border/40 text-sm sm:grid-cols-2 xl:grid-cols-3">
                        {data.audit.map((a) => (
                            <li
                                key={a.action}
                                className="flex items-baseline justify-between gap-2 border-t border-border/40 py-1.5"
                            >
                                <ActionName action={a.action} />
                                <span className="shrink-0 text-muted-foreground tabular-nums">
                                    {t("count", { value: a.count })}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </Panel>
        </>
    );
}

/**
 * Короткий список «что → сколько». Не таблица: в узкой колонке таблице нужна
 * минимальная ширина, и длинное значение вылезало за край карточки.
 */
function TopList({
    items,
    mono,
}: {
    items: { key: string; label: string; value: string }[];
    mono?: boolean;
}) {
    return (
        // Строки разбирают лишнюю высоту, но не больше чем до max-h: короткий
        // список в соседстве с длинным дышит, а не растягивается в три строки.
        <ul className="flex flex-1 flex-col text-sm">
            {items.map((item) => (
                <li
                    key={item.key}
                    className="flex max-h-14 flex-1 items-center justify-between gap-3 border-b border-border/40 py-1.5 last:border-0"
                >
                    <span
                        className={cn(
                            "min-w-0 truncate",
                            mono && "font-mono text-xs",
                        )}
                        title={item.label}
                    >
                        {item.label}
                    </span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                        {item.value}
                    </span>
                </li>
            ))}
        </ul>
    );
}

/**
 * Название действия из аудита; незнакомое показываем как есть. Точка в ключе
 * перевода означает вложенность, поэтому «user.block» ищем как «user_block».
 */
export function ActionName({ action }: { action: string }) {
    const t = useTranslations("admin.audit");
    const key = `actions.${action.replaceAll(".", "_")}` as Parameters<
        typeof t
    >[0];
    return <span className="truncate">{t.has(key) ? t(key) : action}</span>;
}
