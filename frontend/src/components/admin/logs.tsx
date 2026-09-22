"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
    Copy,
    Download,
    Radio,
    RotateCcw,
    Search,
    SlidersHorizontal,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Bars } from "@/components/admin/chart";
import { Cell, LevelDot, Panel, Row, Table } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { api, buildQuery } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { LogEntry, LogPage } from "@/lib/types";

type LevelKey = Parameters<
    ReturnType<typeof useTranslations<"admin.levels">>
>[0];
type ChannelKey = Parameters<
    ReturnType<typeof useTranslations<"admin.channels">>
>[0];
import { cn } from "@/lib/utils";

const LEVELS = [200, 250, 300, 400, 500] as const;
/** Номер уровня Monolog → ключ перевода. */
const LEVEL_NAMES: Record<number, LevelKey> = {
    100: "debug",
    200: "info",
    250: "notice",
    300: "warning",
    400: "error",
    500: "critical",
    550: "alert",
    600: "emergency",
};
const CHANNELS = [
    "http",
    "app",
    "auth",
    "audit",
    "worker",
    "scheduler",
    "security",
] as const;
/**
 * Готовые интервалы: в журнал чаще всего смотрят «что было только что».
 * Отправляем не момент, а выражение — его разбирает сервер. Так ссылка на
 * выгрузку и ключ запроса не зависят от того, в какую секунду нарисовалась
 * страница (иначе сервер и браузер расходятся в разметке).
 */
const PERIODS = {
    "1h": "-1 hour",
    "24h": "-24 hours",
    "7d": "-7 days",
    "30d": "-30 days",
} as const;

type Filters = {
    q: string;
    level: string;
    channel: string;
    period: keyof typeof PERIODS;
    status: string;
    user: string;
    request: string;
    ip: string;
};

const EMPTY: Filters = {
    q: "",
    level: "",
    channel: "",
    period: "24h",
    status: "",
    user: "",
    request: "",
    ip: "",
};

/**
 * Журнал: фильтры сверху, гистограмма, список и подробности в панели справа.
 *
 * Фильтры уезжают в запрос как есть — считает их база. Листаем курсором, а не
 * страницами: под фильтром «ошибки за месяц» записи не разъезжаются, пока
 * сыпется новое.
 */
export function LogsView({ initial }: { initial: Partial<Filters> }) {
    const t = useTranslations("admin.logs");
    const tl = useTranslations("admin.levels");
    const tc = useTranslations("admin.channels");
    const f = useFormat();
    const [filters, setFilters] = useState<Filters>({ ...EMPTY, ...initial });
    const [more, setMore] = useState(false);
    const [live, setLive] = useState(false);
    const [open, setOpen] = useState<LogEntry | null>(null);

    // Период считаем один раз на изменение фильтра: иначе каждый рендер
    // давал бы новое «сейчас» и запрос уходил бы бесконечно.
    const query = useMemo(
        () => ({
            q: filters.q || undefined,
            level: filters.level || undefined,
            channel: filters.channel || undefined,
            status: filters.status || undefined,
            user: filters.user || undefined,
            request: filters.request || undefined,
            ip: filters.ip || undefined,
            from: PERIODS[filters.period],
            limit: 50,
        }),
        [filters],
    );

    const logs = useInfiniteQuery({
        queryKey: ["admin", "logs", query],
        queryFn: ({ pageParam }) =>
            api<LogPage>("/admin/logs", {
                query: { ...query, before: pageParam ?? undefined },
            }),
        initialPageParam: null as number | null,
        getNextPageParam: (last) => last.next,
        refetchInterval: live ? 5000 : false,
    });

    const pages = logs.data?.pages ?? [];
    const items = pages.flatMap((p) => p.items);
    const facets = pages[0]?.facets;
    const total = pages[0]?.total ?? 0;

    const set = (patch: Partial<Filters>) =>
        setFilters((prev) => ({ ...prev, ...patch }));

    return (
        <>
            <Panel>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            value={filters.q}
                            placeholder={t("search")}
                            className="pl-9"
                            onChange={(e) => set({ q: e.target.value })}
                        />
                    </div>
                    <div className="flex gap-1 rounded-xl bg-muted p-1">
                        {(Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map(
                            (key) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => set({ period: key })}
                                    className={cn(
                                        "rounded-lg px-2.5 py-1 text-xs transition-colors",
                                        filters.period === key
                                            ? "bg-background font-medium shadow-sm"
                                            : "text-muted-foreground hover:text-foreground",
                                    )}
                                >
                                    {t(`periods.${key}`)}
                                </button>
                            ),
                        )}
                    </div>
                    <Button
                        variant={live ? "default" : "outline"}
                        size="sm"
                        onClick={() => setLive((v) => !v)}
                    >
                        <Radio data-icon="inline-start" />
                        {t("live")}
                    </Button>
                    <Button asChild variant="outline" size="sm">
                        {/* Прямая ссылка: файл отдаёт API по той же cookie. */}
                        <a
                            href={`/api/v1/admin/logs/export${buildQuery({ ...query, limit: undefined })}`}
                        >
                            <Download data-icon="inline-start" />
                            {t("export")}
                        </a>
                    </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <NativeSelect
                        className="min-w-44"
                        value={filters.level}
                        onChange={(e) => set({ level: e.target.value })}
                    >
                        <NativeSelectOption value="">
                            {t("level")}: {t("any")}
                        </NativeSelectOption>
                        {LEVELS.map((level) => (
                            <NativeSelectOption key={level} value={level}>
                                {t("levelFrom", {
                                    name: tl(LEVEL_NAMES[level]),
                                })}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    <NativeSelect
                        className="min-w-40"
                        value={filters.channel}
                        onChange={(e) => set({ channel: e.target.value })}
                    >
                        <NativeSelectOption value="">
                            {t("channel")}: {t("any")}
                        </NativeSelectOption>
                        {CHANNELS.map((channel) => (
                            <NativeSelectOption key={channel} value={channel}>
                                {tc(channel)}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setMore((v) => !v)}
                    >
                        <SlidersHorizontal data-icon="inline-start" />
                        {t("more")}
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground"
                        onClick={() => setFilters(EMPTY)}
                    >
                        <RotateCcw data-icon="inline-start" />
                        {t("reset")}
                    </Button>
                    <span className="ml-auto text-xs text-muted-foreground">
                        {t("found", {
                            value: f.number(total),
                            more: total >= 10000 ? "yes" : "no",
                        })}
                    </span>
                </div>

                {more && (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        <Input
                            value={filters.status}
                            placeholder={`${t("status")} · ${t("statusHint")}`}
                            onChange={(e) => set({ status: e.target.value })}
                        />
                        <Input
                            value={filters.ip}
                            placeholder={t("ip")}
                            onChange={(e) => set({ ip: e.target.value })}
                        />
                        <Input
                            value={filters.user}
                            placeholder={t("user")}
                            onChange={(e) => set({ user: e.target.value })}
                        />
                        <Input
                            value={filters.request}
                            placeholder={t("request")}
                            onChange={(e) => set({ request: e.target.value })}
                        />
                    </div>
                )}

                {facets && (
                    <div className="flex flex-wrap gap-1">
                        {Object.entries(facets.levels)
                            .sort((a, b) => Number(b[0]) - Number(a[0]))
                            .map(([level, count]) => (
                                <button
                                    key={level}
                                    type="button"
                                    onClick={() => set({ level })}
                                    className="flex items-center gap-1.5 rounded-full border border-border/60 px-2 py-0.5 text-xs transition-colors hover:bg-muted"
                                >
                                    <LevelDot level={Number(level)} />
                                    {tl(LEVEL_NAMES[Number(level)] ?? "info")}
                                    <span className="text-muted-foreground tabular-nums">
                                        {f.number(count)}
                                    </span>
                                </button>
                            ))}
                    </div>
                )}
            </Panel>

            {facets && facets.series.length > 1 && (
                <Panel title={t("histogram")}>
                    <Bars
                        data={facets.series.map((s) => ({
                            label: f.stamp(s.at),
                            value: s.count,
                            extra: s.errors,
                        }))}
                        format={f.number}
                    />
                </Panel>
            )}

            <Panel className="min-h-64">
                {logs.isLoading ? (
                    <div className="flex flex-col gap-2">
                        {Array.from({ length: 8 }, (_, i) => (
                            <Skeleton key={i} className="h-7" />
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">
                        {t("empty")}
                    </p>
                ) : (
                    <Table
                        head={[
                            "",
                            t("columns.time"),
                            t("columns.channel"),
                            t("columns.message"),
                            t("columns.status"),
                        ]}
                    >
                        {items.map((item) => (
                            <Row key={item.id} onClick={() => setOpen(item)}>
                                <Cell className="w-4">
                                    <LevelDot level={item.level} />
                                </Cell>
                                <Cell className="w-36 font-mono text-xs whitespace-nowrap text-muted-foreground">
                                    {f.stamp(item.at)}
                                </Cell>
                                <Cell className="w-24 text-xs text-muted-foreground">
                                    {tc(item.channel as ChannelKey)}
                                </Cell>
                                <Cell className="max-w-0">
                                    <span className="block truncate">
                                        {item.message}
                                    </span>
                                    {item.user && (
                                        <span className="block truncate text-xs text-muted-foreground">
                                            {item.user.name}
                                        </span>
                                    )}
                                </Cell>
                                <Cell className="w-24 text-right text-xs whitespace-nowrap tabular-nums">
                                    {item.status && (
                                        <span
                                            className={cn(
                                                item.status >= 500
                                                    ? "text-destructive"
                                                    : item.status >= 400
                                                      ? "text-warning"
                                                      : "text-muted-foreground",
                                            )}
                                        >
                                            {item.status}
                                        </span>
                                    )}
                                    {item.duration_ms !== null && (
                                        <span className="ml-2 text-muted-foreground">
                                            {t("duration", {
                                                value: item.duration_ms,
                                            })}
                                        </span>
                                    )}
                                </Cell>
                            </Row>
                        ))}
                    </Table>
                )}
                {logs.hasNextPage && (
                    <Button
                        variant="outline"
                        className="self-center"
                        disabled={logs.isFetchingNextPage}
                        onClick={() => void logs.fetchNextPage()}
                    >
                        {t("loadMore")}
                    </Button>
                )}
            </Panel>

            <Details entry={open} onClose={() => setOpen(null)} />
        </>
    );
}

/** Подробности записи и вся цепочка запроса рядом. */
function Details({
    entry,
    onClose,
}: {
    entry: LogEntry | null;
    onClose: () => void;
}) {
    const t = useTranslations("admin.logs");
    const tl = useTranslations("admin.levels");
    const tc = useTranslations("admin.channels");
    const f = useFormat();

    const trace = useQuery({
        queryKey: ["admin", "trace", entry?.request_id],
        queryFn: () =>
            api<{ items: LogEntry[] }>(
                `/admin/logs/trace/${entry?.request_id}`,
            ),
        enabled: !!entry?.request_id,
    });

    return (
        <Sheet open={!!entry} onOpenChange={(open) => !open && onClose()}>
            <SheetContent
                side="right"
                className="w-full gap-0 overflow-y-auto sm:max-w-xl"
            >
                {entry && (
                    <>
                        <SheetHeader className="border-b border-border/60">
                            <SheetTitle className="flex items-center gap-2">
                                <LevelDot level={entry.level} />
                                {t("details")}
                            </SheetTitle>
                            <SheetDescription>
                                {f.stamp(entry.at)} ·{" "}
                                {tl(entry.level_name as LevelKey)} ·{" "}
                                {tc(entry.channel as ChannelKey)}
                            </SheetDescription>
                        </SheetHeader>
                        <div className="flex flex-col gap-4 p-4">
                            <p className="text-sm break-words">
                                {entry.message}
                            </p>
                            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                                {entry.method && (
                                    <Field label={t("columns.request")}>
                                        <span className="font-mono text-xs">
                                            {entry.method} {entry.path}
                                        </span>
                                    </Field>
                                )}
                                {entry.status !== null && (
                                    <Field label={t("columns.status")}>
                                        {entry.status}
                                        {entry.duration_ms !== null &&
                                            ` · ${t("duration", { value: entry.duration_ms })}`}
                                    </Field>
                                )}
                                {entry.ip && (
                                    <Field label={t("ip")}>{entry.ip}</Field>
                                )}
                                {entry.user && (
                                    <Field label={t("openUser")}>
                                        <Link
                                            href={`/admin/users/${entry.user.id}`}
                                            className="underline underline-offset-2"
                                        >
                                            {entry.user.name}
                                        </Link>
                                    </Field>
                                )}
                                {entry.request_id && (
                                    <Field label={t("request")}>
                                        <button
                                            type="button"
                                            className="flex items-center gap-1 font-mono text-xs hover:underline"
                                            onClick={() => {
                                                void navigator.clipboard.writeText(
                                                    entry.request_id ?? "",
                                                );
                                                toast.success(t("copied"));
                                            }}
                                        >
                                            {entry.request_id}
                                            <Copy className="size-3" />
                                        </button>
                                    </Field>
                                )}
                            </dl>

                            {Object.keys(entry.context).length > 0 && (
                                <div className="flex flex-col gap-1">
                                    <span className="text-xs text-muted-foreground">
                                        {t("context")}
                                    </span>
                                    <pre className="overflow-x-auto rounded-xl bg-muted/50 p-3 font-mono text-xs">
                                        {JSON.stringify(entry.context, null, 2)}
                                    </pre>
                                </div>
                            )}

                            {(trace.data?.items.length ?? 0) > 1 && (
                                <div className="flex flex-col gap-1">
                                    <span className="text-xs text-muted-foreground">
                                        {t("trace")} · {t("traceHint")}
                                    </span>
                                    <ul className="flex flex-col gap-1">
                                        {trace.data?.items.map((item) => (
                                            <li
                                                key={item.id}
                                                className={cn(
                                                    "flex items-center gap-2 rounded-lg px-2 py-1 text-xs",
                                                    item.id === entry.id &&
                                                        "bg-muted",
                                                )}
                                            >
                                                <LevelDot level={item.level} />
                                                <span className="font-mono text-muted-foreground">
                                                    {f.stamp(item.at)}
                                                </span>
                                                <span className="truncate">
                                                    {item.message}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}

function Field({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    return (
        <>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{children}</dd>
        </>
    );
}
