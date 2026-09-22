"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ActionName } from "@/components/admin/dashboard";
import { Cell, Panel, Row, Table } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { AuditEntry } from "@/lib/types";

type Page = { items: AuditEntry[]; next: number | null };

/**
 * Аудит: кто из сотрудников что сделал и на каком основании. Отдельно от
 * журнала — эти записи не стираются по сроку хранения.
 */
export function AuditView() {
    const t = useTranslations("admin.audit");
    const tl = useTranslations("admin.logs");
    const f = useFormat();
    const [action, setAction] = useState("");
    const [openId, setOpenId] = useState<number | null>(null);

    const audit = useInfiniteQuery({
        queryKey: ["admin", "audit", action],
        queryFn: ({ pageParam }) =>
            api<Page>("/admin/audit", {
                query: {
                    action: action || undefined,
                    before: pageParam ?? undefined,
                    limit: 50,
                },
            }),
        initialPageParam: null as number | null,
        getNextPageParam: (last) => last.next,
    });

    const items = audit.data?.pages.flatMap((p) => p.items) ?? [];

    return (
        <Panel
            title={t("title")}
            hint={t("hint")}
            action={
                <Input
                    value={action}
                    placeholder={t("filterAction")}
                    className="h-8 w-48"
                    onChange={(e) => setAction(e.target.value)}
                />
            }
        >
            {audit.isLoading ? (
                <div className="flex flex-col gap-2">
                    {Array.from({ length: 6 }, (_, i) => (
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
                        t("when"),
                        t("actor"),
                        t("action"),
                        t("subject"),
                        t("reason"),
                    ]}
                >
                    {items.map((item) => (
                        <Row
                            key={item.id}
                            onClick={() =>
                                setOpenId(openId === item.id ? null : item.id)
                            }
                        >
                            <Cell className="w-36 font-mono text-xs whitespace-nowrap text-muted-foreground">
                                {f.stamp(item.at)}
                            </Cell>
                            <Cell className="w-40 truncate">
                                {item.actor?.name ?? "—"}
                                {item.ip && (
                                    <span className="block text-xs text-muted-foreground">
                                        {item.ip}
                                    </span>
                                )}
                            </Cell>
                            <Cell className="w-48">
                                <ActionName action={item.action} />
                            </Cell>
                            <Cell className="w-40 truncate font-mono text-xs">
                                {item.subject_type === "user" &&
                                item.subject_id ? (
                                    <Link
                                        href={`/admin/users/${item.subject_id}`}
                                        className="hover:underline"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        {item.subject_id.slice(0, 8)}
                                    </Link>
                                ) : (
                                    (item.subject_id?.slice(0, 16) ?? "")
                                )}
                            </Cell>
                            <Cell className="max-w-0">
                                <span className="block truncate text-xs">
                                    {item.reason}
                                </span>
                                {openId === item.id &&
                                    Object.keys(item.details).length > 0 && (
                                        <pre className="mt-1 overflow-x-auto rounded-lg bg-muted/50 p-2 font-mono text-[11px]">
                                            {JSON.stringify(
                                                item.details,
                                                null,
                                                2,
                                            )}
                                        </pre>
                                    )}
                            </Cell>
                        </Row>
                    ))}
                </Table>
            )}
            {audit.hasNextPage && (
                <Button
                    variant="outline"
                    className="self-center"
                    disabled={audit.isFetchingNextPage}
                    onClick={() => void audit.fetchNextPage()}
                >
                    {tl("loadMore")}
                </Button>
            )}
        </Panel>
    );
}
