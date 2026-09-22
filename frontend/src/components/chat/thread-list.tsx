"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import type { ChatThread } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Поиск появляется, когда список перестаёт помещаться в экран. */
const SEARCH_FROM = 5;

type Props = {
    items: ChatThread[];
    trip: string | null;
    passenger: string | null;
    loading: boolean;
};

export function ThreadList({ items, trip, passenger, loading }: Props) {
    const t = useTranslations("messages");
    const [query, setQuery] = useState("");

    // Диалоги о предстоящих поездках — сверху: именно там договариваются о
    // встрече, а переписка по завершённым нужна редко.
    const [upcoming, archive] = useMemo(() => {
        const q = query.trim().toLowerCase();
        const found = q
            ? items.filter(
                  (th) =>
                      th.peer.name.toLowerCase().includes(q) ||
                      th.route.toLowerCase().includes(q),
              )
            : items;
        return [
            found.filter(
                (th) =>
                    th.status === "published" || th.status === "in_progress",
            ),
            found.filter(
                (th) =>
                    th.status !== "published" && th.status !== "in_progress",
            ),
        ];
    }, [items, query]);

    return (
        <>
            <div className="flex items-center justify-between gap-2 border-b border-border/60 p-4">
                <span className="font-medium">{t("title")}</span>
            </div>
            {items.length >= SEARCH_FROM && (
                <div className="relative border-b border-border/60 p-2">
                    <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t("search")}
                        className="h-9 pl-8"
                        aria-label={t("search")}
                    />
                </div>
            )}
            <div className="flex-1 overflow-y-auto">
                {loading && <Skeleton className="m-3 h-16" />}
                {!loading && items.length === 0 && (
                    <p className="p-6 text-center text-sm text-muted-foreground">
                        {t("empty")}
                    </p>
                )}
                {!loading &&
                    items.length > 0 &&
                    upcoming.length + archive.length === 0 && (
                        <p className="p-6 text-center text-sm text-muted-foreground">
                            {t("nothingFound")}
                        </p>
                    )}
                {(
                    [
                        ["upcoming", upcoming],
                        ["archive", archive],
                    ] as const
                ).map(
                    ([key, group]) =>
                        group.length > 0 && (
                            <section key={key}>
                                {/* Заголовок нужен, только когда есть что отделять. */}
                                {upcoming.length > 0 && archive.length > 0 && (
                                    <h2 className="bg-muted/40 px-4 py-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                        {t(key)}
                                    </h2>
                                )}
                                {group.map((th) => (
                                    <Row
                                        key={th.trip_id + th.passenger_id}
                                        thread={th}
                                        active={
                                            th.trip_id === trip &&
                                            th.passenger_id === passenger
                                        }
                                    />
                                ))}
                            </section>
                        ),
                )}
            </div>
        </>
    );
}

function Row({ thread, active }: { thread: ChatThread; active: boolean }) {
    const t = useTranslations("messages");
    const f = useFormat();
    const { last } = thread;
    const preview =
        last.kind === "image"
            ? t("photo")
            : last.kind === "file"
              ? (last.name ?? t("file"))
              : last.body;

    return (
        <Link
            href={`/messages?trip=${thread.trip_id}&passenger=${thread.passenger_id}`}
            className={cn(
                "flex gap-3 border-b border-border/40 p-3 transition-colors hover:bg-muted/40",
                active && "bg-muted/60",
            )}
        >
            <UserAvatar
                name={thread.peer.name}
                seed={thread.peer.avatar_seed}
                src={thread.peer.avatar_url}
            />
            <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">
                        {thread.peer.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                        {f.time(last.at)}
                    </span>
                </span>
                <span className="flex items-center gap-1.5">
                    {/* Роль собеседника, а не своя: подпись стоит под его именем. */}
                    <Badge
                        variant="outline"
                        className="shrink-0 px-1 py-0 text-[10px]"
                    >
                        {t(
                            `role.${thread.role === "driver" ? "passenger" : "driver"}`,
                        )}
                    </Badge>
                    <span className="truncate text-xs text-muted-foreground">
                        {thread.route}
                    </span>
                </span>
                <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs">
                        {last.mine && (
                            <span className="text-muted-foreground">
                                {t("you")}{" "}
                            </span>
                        )}
                        {preview}
                    </span>
                    {thread.unread > 0 && (
                        <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] text-brand-foreground">
                            {thread.unread}
                        </span>
                    )}
                </span>
            </div>
        </Link>
    );
}
