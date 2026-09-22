"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    ArrowLeft,
    Ban,
    FileText,
    LogOut,
    MessageSquare,
    ScrollText,
    ShieldCheck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import {
    Cell,
    Panel,
    ReasonDialog,
    Row,
    RoleBadge,
    Table,
} from "@/components/admin/parts";
import { useAdminRole } from "@/components/admin/shell";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Link, useRouter } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { AdminUser, Role } from "@/lib/types";

type Dialogs = null | "block" | "role" | "report" | "messages";

/** Карточка человека: сведения, меры и переходы в журнал и справку. */
export function UserCard({ id }: { id: string }) {
    const t = useTranslations("admin.user");
    const tr = useTranslations("admin.roles");
    const ts = useTranslations("status.trip");
    const tb = useTranslations("status.booking");
    const f = useFormat();
    const router = useRouter();
    const client = useQueryClient();
    const errorText = useErrorText();
    const [dialog, setDialog] = useState<Dialogs>(null);
    const [nextRole, setNextRole] = useState<Role>("user");
    const [roleReason, setRoleReason] = useState("");
    const isAdmin = useAdminRole() === "admin";

    const user = useQuery({
        queryKey: ["admin", "user", id],
        queryFn: () => api<AdminUser>(`/admin/users/${id}`),
    });

    const done = (message: string) => {
        toast.success(message);
        setDialog(null);
        void client.invalidateQueries({ queryKey: ["admin", "user", id] });
    };

    const block = useMutation({
        mutationFn: (reason: string) =>
            api<AdminUser>(`/admin/users/${id}/block`, {
                method: "POST",
                body: { reason },
            }),
        onSuccess: () => done(t("block")),
        onError: (e) => toast.error(errorText(e)),
    });

    const unblock = useMutation({
        mutationFn: () =>
            api<AdminUser>(`/admin/users/${id}/unblock`, { method: "POST" }),
        onSuccess: () => done(t("unblock")),
        onError: (e) => toast.error(errorText(e)),
    });

    const changeRole = useMutation({
        mutationFn: () =>
            api<AdminUser>(`/admin/users/${id}/role`, {
                method: "POST",
                body: { role: nextRole, reason: roleReason },
            }),
        onSuccess: () => done(t("role")),
        onError: (e) => toast.error(errorText(e)),
    });

    const logout = useMutation({
        mutationFn: () =>
            api<{ sessions: number }>(`/admin/users/${id}/logout`, {
                method: "POST",
            }),
        onSuccess: (data) => done(t("logoutDone", { count: data.sessions })),
        onError: (e) => toast.error(errorText(e)),
    });

    if (user.isLoading || !user.data) {
        return <Skeleton className="h-64 rounded-2xl" />;
    }
    const person = user.data;

    return (
        <>
            <Button
                asChild
                variant="ghost"
                size="sm"
                className="self-start text-muted-foreground"
            >
                <Link href="/admin/users">
                    <ArrowLeft data-icon="inline-start" />
                    {t("back")}
                </Link>
            </Button>

            <Panel>
                <div className="flex flex-wrap items-start gap-4">
                    <UserAvatar
                        name={person.name}
                        seed={person.avatar_seed}
                        src={person.avatar_url}
                        size="lg"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2">
                            <h1 className="text-lg font-semibold">
                                {person.name}
                            </h1>
                            <RoleBadge role={person.role} />
                            {person.blocked_at && (
                                <Badge variant="destructive">
                                    <Ban />
                                    {t("blocked", {
                                        when: f.day(person.blocked_at),
                                    })}
                                </Badge>
                            )}
                        </span>
                        <span className="text-sm text-muted-foreground">
                            {person.email}
                            {person.phone && ` · ${person.phone}`}
                        </span>
                        {person.blocked_reason && (
                            <span className="text-sm text-destructive">
                                {t("blockedReason", {
                                    reason: person.blocked_reason,
                                })}
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDialog("report")}
                        >
                            <FileText data-icon="inline-start" />
                            {t("report")}
                        </Button>
                        <Button asChild variant="outline" size="sm">
                            <Link href={`/admin/logs?user=${person.id}`}>
                                <ScrollText data-icon="inline-start" />
                                {t("tabs.logins")}
                            </Link>
                        </Button>
                        {isAdmin && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setDialog("messages")}
                            >
                                <MessageSquare data-icon="inline-start" />
                                {t("messages")}
                            </Button>
                        )}
                    </div>
                </div>

                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <Item
                        label={t("joined")}
                        value={f.day(person.created_at)}
                    />
                    <Item
                        label={t("seen")}
                        value={
                            person.last_seen_at
                                ? f.ago(person.last_seen_at)
                                : "—"
                        }
                    />
                    <Item
                        label={t("sessions")}
                        value={String(person.sessions)}
                    />
                    <Item label={t("locale")} value={person.locale} />
                    <Item
                        label={t("birth")}
                        value={
                            person.birth_year ? String(person.birth_year) : "—"
                        }
                    />
                    <Item
                        label={t("totp")}
                        value={person.totp ? t("totpOn") : t("totpOff")}
                    />
                </dl>

                <dl className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border/60 pt-3 text-sm">
                    <Item
                        label={t("tabs.trips")}
                        value={String(person.trips)}
                    />
                    <Item
                        label={t("tabs.bookings")}
                        value={String(person.bookings)}
                    />
                    <Item
                        label={t("tabs.requests")}
                        value={String(person.requests)}
                    />
                    <Item label={t("tabs.cars")} value={String(person.cars)} />
                    <Item
                        label={t("tabs.reviews")}
                        value={
                            person.rating
                                ? `${person.rating} · ${person.reviews}`
                                : String(person.reviews)
                        }
                    />
                    <Item
                        label={t("messages")}
                        value={String(person.messages)}
                    />
                </dl>

                {isAdmin && (
                    <div className="flex flex-wrap gap-2 border-t border-border/60 pt-3">
                        {person.blocked_at ? (
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={unblock.isPending}
                                onClick={() => unblock.mutate()}
                            >
                                {t("unblock")}
                            </Button>
                        ) : (
                            <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setDialog("block")}
                            >
                                <Ban data-icon="inline-start" />
                                {t("block")}
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setNextRole(person.role);
                                setDialog("role");
                            }}
                        >
                            <ShieldCheck data-icon="inline-start" />
                            {t("role")}
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={logout.isPending}
                            onClick={() => logout.mutate()}
                        >
                            <LogOut data-icon="inline-start" />
                            {t("logout")}
                        </Button>
                    </div>
                )}
            </Panel>

            <div className="grid gap-4 lg:grid-cols-2">
                {/* Последние поездки и брони: с ними поддержка работает чаще
                    всего, поэтому они в карточке, а не в справке. */}
                <Panel title={t("tabs.trips")}>
                    {person.recent_trips.length === 0 ? (
                        <p className="my-auto text-center text-sm text-muted-foreground">
                            {t("nothing")}
                        </p>
                    ) : (
                        <Table head={["", "", ""]}>
                            {person.recent_trips.map((trip) => (
                                <Row key={trip.id}>
                                    <Cell className="max-w-0 truncate">
                                        <Link
                                            href={`/trips/${trip.id}`}
                                            className="hover:underline"
                                        >
                                            {trip.origin_label} →{" "}
                                            {trip.dest_label}
                                        </Link>
                                    </Cell>
                                    <Cell className="w-28 text-xs whitespace-nowrap text-muted-foreground">
                                        {f.day(trip.departure_at)}
                                    </Cell>
                                    <Cell className="w-28 text-xs text-muted-foreground">
                                        {ts(trip.status)}
                                    </Cell>
                                </Row>
                            ))}
                        </Table>
                    )}
                </Panel>

                <Panel title={t("tabs.bookings")}>
                    {person.recent_bookings.length === 0 ? (
                        <p className="my-auto text-center text-sm text-muted-foreground">
                            {t("nothing")}
                        </p>
                    ) : (
                        <Table head={["", "", ""]}>
                            {person.recent_bookings.map((booking) => (
                                <Row key={booking.id}>
                                    <Cell className="max-w-0 truncate">
                                        <Link
                                            href={`/trips/${booking.trip_id}`}
                                            className="hover:underline"
                                        >
                                            {booking.origin_label} →{" "}
                                            {booking.dest_label}
                                        </Link>
                                    </Cell>
                                    <Cell className="w-28 text-xs whitespace-nowrap text-muted-foreground">
                                        {f.day(booking.departure_at)}
                                    </Cell>
                                    <Cell className="w-28 text-xs text-muted-foreground">
                                        {tb(booking.status)}
                                    </Cell>
                                </Row>
                            ))}
                        </Table>
                    )}
                </Panel>
            </div>

            <ReasonDialog
                open={dialog === "block"}
                onOpenChange={(open) => setDialog(open ? "block" : null)}
                title={t("blockTitle")}
                hint={t("blockHint")}
                action={t("block")}
                pending={block.isPending}
                onConfirm={(reason) => block.mutate(reason)}
            />

            <ReasonDialog
                open={dialog === "report"}
                onOpenChange={(open) => setDialog(open ? "report" : null)}
                title={t("reportTitle")}
                hint={t("reportHint")}
                action={t("confirm")}
                onConfirm={(reason) =>
                    router.push(
                        `/admin/users/${id}/report?reason=${encodeURIComponent(reason)}`,
                    )
                }
            />

            <MessagesDialog
                id={id}
                open={dialog === "messages"}
                onOpenChange={(open) => setDialog(open ? "messages" : null)}
            />

            <Dialog
                open={dialog === "role"}
                onOpenChange={(open) => setDialog(open ? "role" : null)}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("roleTitle")}</DialogTitle>
                        <DialogDescription>{t("roleHint")}</DialogDescription>
                    </DialogHeader>
                    <NativeSelect
                        className="w-full"
                        value={nextRole}
                        onChange={(e) => setNextRole(e.target.value as Role)}
                    >
                        {(["user", "support", "admin"] as const).map((r) => (
                            <NativeSelectOption key={r} value={r}>
                                {tr(r)}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    <Textarea
                        rows={2}
                        value={roleReason}
                        placeholder={t("reasonPlaceholder")}
                        onChange={(e) => setRoleReason(e.target.value)}
                    />
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setDialog(null)}>
                            {t("cancel")}
                        </Button>
                        <Button
                            disabled={
                                roleReason.trim().length < 5 ||
                                changeRole.isPending
                            }
                            onClick={() => changeRole.mutate()}
                        >
                            {t("confirm")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/** Переписка: только администратору, только с основанием и всегда в аудите. */
function MessagesDialog({
    id,
    open,
    onOpenChange,
}: {
    id: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const t = useTranslations("admin.user");
    const f = useFormat();
    const errorText = useErrorText();
    const [items, setItems] = useState<Record<string, unknown>[] | null>(null);

    const load = useMutation({
        mutationFn: (reason: string) =>
            api<{ items: Record<string, unknown>[] }>(
                `/admin/users/${id}/messages`,
                { query: { reason } },
            ),
        onSuccess: (data) => setItems(data.items),
        onError: (e) => toast.error(errorText(e)),
    });

    if (items === null) {
        return (
            <ReasonDialog
                open={open}
                onOpenChange={onOpenChange}
                title={t("messagesTitle")}
                hint={t("messagesHint")}
                action={t("confirm")}
                pending={load.isPending}
                onConfirm={(reason) => load.mutate(reason)}
            />
        );
    }

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next) setItems(null);
                onOpenChange(next);
            }}
        >
            <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{t("messagesTitle")}</DialogTitle>
                    <DialogDescription>{t("messagesHint")}</DialogDescription>
                </DialogHeader>
                <Table
                    head={[
                        t("messageColumns.when"),
                        t("messageColumns.who"),
                        t("messageColumns.text"),
                    ]}
                >
                    {items.map((m) => (
                        <Row key={String(m.id)}>
                            <Cell className="w-32 font-mono text-xs whitespace-nowrap text-muted-foreground">
                                {f.stamp(String(m.created_at))}
                            </Cell>
                            <Cell className="w-32 truncate text-xs">
                                {String(m.sender_name)}
                            </Cell>
                            <Cell className="max-w-0 text-xs">
                                <span className="block break-words">
                                    {String(m.body ?? "")}
                                </span>
                                {!!m.file_name && (
                                    <span className="text-muted-foreground">
                                        {t("attachment", {
                                            name: String(m.file_name),
                                        })}
                                    </span>
                                )}
                            </Cell>
                        </Row>
                    ))}
                </Table>
            </DialogContent>
        </Dialog>
    );
}

function Item({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex flex-col">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
        </div>
    );
}
