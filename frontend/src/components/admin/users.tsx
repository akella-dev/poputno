"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Ban, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Cell, Panel, Row, RoleBadge, Table } from "@/components/admin/parts";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { AdminUserRow } from "@/lib/types";

const SORTS = ["created", "seen", "name", "trips"] as const;
const PAGE = 25;

/** Поиск людей: строка, роль, блокировка и сортировка. */
export function UsersView() {
    const t = useTranslations("admin.users");
    const f = useFormat();
    const router = useRouter();
    const [q, setQ] = useState("");
    const [role, setRole] = useState("");
    const [sort, setSort] = useState<(typeof SORTS)[number]>("created");
    const [offset, setOffset] = useState(0);

    const users = useQuery({
        queryKey: ["admin", "users", q, role, sort, offset],
        queryFn: () =>
            api<{ items: AdminUserRow[]; total: number }>("/admin/users", {
                query: {
                    q: q || undefined,
                    role: role === "blocked" ? undefined : role || undefined,
                    blocked: role === "blocked" ? 1 : undefined,
                    sort,
                    limit: PAGE,
                    offset,
                },
            }),
        // Прежняя страница остаётся на экране, пока грузится новая.
        placeholderData: keepPreviousData,
    });

    const total = users.data?.total ?? 0;

    return (
        <Panel
            title={t("title")}
            action={
                <span className="text-xs text-muted-foreground">
                    {t("found", { count: total })}
                </span>
            }
        >
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={q}
                        placeholder={t("search")}
                        className="pl-9"
                        onChange={(e) => {
                            setQ(e.target.value);
                            setOffset(0);
                        }}
                    />
                </div>
                <NativeSelect
                    value={role}
                    onChange={(e) => {
                        setRole(e.target.value);
                        setOffset(0);
                    }}
                >
                    <NativeSelectOption value="">
                        {t("role")}: {t("all")}
                    </NativeSelectOption>
                    <NativeSelectOption value="staff">
                        {t("staff")}
                    </NativeSelectOption>
                    <NativeSelectOption value="blocked">
                        {t("blocked")}
                    </NativeSelectOption>
                </NativeSelect>
                <NativeSelect
                    value={sort}
                    onChange={(e) =>
                        setSort(e.target.value as (typeof SORTS)[number])
                    }
                >
                    {SORTS.map((key) => (
                        <NativeSelectOption key={key} value={key}>
                            {t(`sorts.${key}`)}
                        </NativeSelectOption>
                    ))}
                </NativeSelect>
            </div>

            {users.isLoading ? (
                <div className="flex flex-col gap-2">
                    {Array.from({ length: 8 }, (_, i) => (
                        <Skeleton key={i} className="h-10" />
                    ))}
                </div>
            ) : (users.data?.items.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                    {t("empty")}
                </p>
            ) : (
                <Table
                    head={[
                        t("columns.person"),
                        t("columns.role"),
                        t("columns.joined"),
                        t("columns.seen"),
                        t("columns.activity"),
                    ]}
                >
                    {users.data?.items.map((user) => (
                        <Row
                            key={user.id}
                            onClick={() =>
                                router.push(`/admin/users/${user.id}`)
                            }
                        >
                            <Cell className="max-w-0">
                                <span className="flex items-center gap-2">
                                    <UserAvatar
                                        name={user.name}
                                        seed={user.avatar_seed}
                                        src={user.avatar_url}
                                        size="sm"
                                    />
                                    <span className="flex min-w-0 flex-col">
                                        <span className="flex items-center gap-1 truncate">
                                            {user.name}
                                            {user.blocked_at && (
                                                <Ban className="size-3.5 shrink-0 text-destructive" />
                                            )}
                                        </span>
                                        <span className="truncate text-xs text-muted-foreground">
                                            {user.email}
                                        </span>
                                    </span>
                                </span>
                            </Cell>
                            <Cell className="w-28">
                                <RoleBadge role={user.role} />
                            </Cell>
                            <Cell className="w-28 text-xs whitespace-nowrap text-muted-foreground">
                                {f.day(user.created_at)}
                            </Cell>
                            <Cell className="w-32 text-xs whitespace-nowrap text-muted-foreground">
                                {user.last_seen_at
                                    ? f.ago(user.last_seen_at)
                                    : t("never")}
                            </Cell>
                            <Cell className="w-40 text-xs whitespace-nowrap text-muted-foreground">
                                {t("tripsShort", { value: user.trips })} ·{" "}
                                {t("bookingsShort", { value: user.bookings })}
                            </Cell>
                        </Row>
                    ))}
                </Table>
            )}

            {total > PAGE && (
                <div className="flex items-center justify-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={offset === 0}
                        onClick={() => setOffset((o) => Math.max(0, o - PAGE))}
                    >
                        {t("prev")}
                    </Button>
                    <span className="text-xs text-muted-foreground tabular-nums">
                        {offset + 1}–{Math.min(offset + PAGE, total)}
                    </span>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={offset + PAGE >= total}
                        onClick={() => setOffset((o) => o + PAGE)}
                    >
                        {t("next")}
                    </Button>
                </div>
            )}
        </Panel>
    );
}
