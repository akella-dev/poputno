"use client";

import {
    keepPreviousData,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { MapPin, Search, Siren, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import {
    Cell,
    Panel,
    ReasonDialog,
    Row,
    Table,
} from "@/components/admin/parts";
import { useAdminRole } from "@/components/admin/shell";
import { Rating } from "@/components/rating";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { AdminReview, AdminTrip, SosEvent } from "@/lib/types";

const STATUSES = [
    "published",
    "in_progress",
    "completed",
    "cancelled",
] as const;

/** Модерация: поездки, отзывы и тревожные кнопки. */
export function ContentView() {
    const t = useTranslations("admin.content");
    const role = useAdminRole();

    return (
        <Tabs defaultValue="trips" className="gap-4">
            <TabsList>
                <TabsTrigger value="trips">{t("tabs.trips")}</TabsTrigger>
                <TabsTrigger value="reviews">{t("tabs.reviews")}</TabsTrigger>
                <TabsTrigger value="safety">{t("tabs.safety")}</TabsTrigger>
            </TabsList>
            <TabsContent value="trips">
                <Trips isAdmin={role === "admin"} />
            </TabsContent>
            <TabsContent value="reviews">
                <Reviews isAdmin={role === "admin"} />
            </TabsContent>
            <TabsContent value="safety">
                <Safety />
            </TabsContent>
        </Tabs>
    );
}

function Trips({ isAdmin }: { isAdmin: boolean }) {
    const t = useTranslations("admin.content");
    const ts = useTranslations("status.trip");
    const f = useFormat();
    const client = useQueryClient();
    const errorText = useErrorText();
    const [q, setQ] = useState("");
    const [status, setStatus] = useState("");
    const [cancelId, setCancelId] = useState<string | null>(null);

    const trips = useQuery({
        queryKey: ["admin", "trips", q, status],
        queryFn: () =>
            api<{ items: AdminTrip[]; total: number }>("/admin/trips", {
                query: {
                    q: q || undefined,
                    status: status || undefined,
                    limit: 30,
                },
            }),
        placeholderData: keepPreviousData,
    });

    const cancel = useMutation({
        mutationFn: (reason: string) =>
            api<{ passengers: number }>(`/admin/trips/${cancelId}/cancel`, {
                method: "POST",
                body: { reason },
            }),
        onSuccess: (data) => {
            toast.success(t("cancelDone", { count: data.passengers }));
            setCancelId(null);
            void client.invalidateQueries({ queryKey: ["admin", "trips"] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    return (
        <Panel>
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={q}
                        placeholder={t("search")}
                        className="pl-9"
                        onChange={(e) => setQ(e.target.value)}
                    />
                </div>
                <NativeSelect
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                >
                    <NativeSelectOption value="">
                        {t("status")}: {t("any")}
                    </NativeSelectOption>
                    {STATUSES.map((s) => (
                        <NativeSelectOption key={s} value={s}>
                            {ts(s)}
                        </NativeSelectOption>
                    ))}
                </NativeSelect>
            </div>

            {trips.isLoading ? (
                <Skeleton className="h-48" />
            ) : (trips.data?.items.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                    {t("empty")}
                </p>
            ) : (
                <Table
                    head={[
                        t("columns.route"),
                        t("columns.driver"),
                        t("columns.departure"),
                        t("columns.status"),
                        t("columns.bookings"),
                        "",
                    ]}
                >
                    {trips.data?.items.map((trip) => (
                        <Row key={trip.id}>
                            <Cell className="max-w-0 truncate">
                                <Link
                                    href={`/trips/${trip.id}`}
                                    className="hover:underline"
                                >
                                    {trip.origin_label} → {trip.dest_label}
                                </Link>
                            </Cell>
                            <Cell className="w-36 truncate">
                                <Link
                                    href={`/admin/users/${trip.driver_id}`}
                                    className="hover:underline"
                                >
                                    {trip.driver_name}
                                </Link>
                            </Cell>
                            <Cell className="w-32 text-xs whitespace-nowrap text-muted-foreground">
                                {f.day(trip.departure_at)},{" "}
                                {f.time(trip.departure_at)}
                            </Cell>
                            <Cell className="w-28">
                                <Badge variant="secondary">
                                    {ts(trip.status)}
                                </Badge>
                            </Cell>
                            <Cell className="w-16 text-center tabular-nums">
                                {trip.bookings}
                            </Cell>
                            <Cell className="w-20 text-right">
                                {isAdmin && trip.status === "published" && (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        className="text-destructive"
                                        onClick={() => setCancelId(trip.id)}
                                    >
                                        {t("cancel")}
                                    </Button>
                                )}
                            </Cell>
                        </Row>
                    ))}
                </Table>
            )}

            <ReasonDialog
                open={cancelId !== null}
                onOpenChange={(open) => !open && setCancelId(null)}
                title={t("cancelTitle")}
                hint={t("cancelHint")}
                action={t("cancel")}
                pending={cancel.isPending}
                onConfirm={(reason) => cancel.mutate(reason)}
            />
        </Panel>
    );
}

function Reviews({ isAdmin }: { isAdmin: boolean }) {
    const t = useTranslations("admin.content");
    const f = useFormat();
    const client = useQueryClient();
    const errorText = useErrorText();
    const [q, setQ] = useState("");
    const [low, setLow] = useState(true);
    const [deleteId, setDeleteId] = useState<string | null>(null);

    const reviews = useQuery({
        queryKey: ["admin", "reviews", q, low],
        queryFn: () =>
            api<{ items: AdminReview[]; total: number }>("/admin/reviews", {
                query: {
                    q: q || undefined,
                    low: low ? 1 : undefined,
                    limit: 30,
                },
            }),
        placeholderData: keepPreviousData,
    });

    const remove = useMutation({
        mutationFn: (reason: string) =>
            api(`/admin/reviews/${deleteId}`, {
                method: "DELETE",
                body: { reason },
            }),
        onSuccess: () => {
            toast.success(t("deleted"));
            setDeleteId(null);
            void client.invalidateQueries({ queryKey: ["admin", "reviews"] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    return (
        <Panel>
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={q}
                        placeholder={t("reviewSearch")}
                        className="pl-9"
                        onChange={(e) => setQ(e.target.value)}
                    />
                </div>
                <Label className="flex items-center gap-2 text-sm">
                    <Checkbox
                        checked={low}
                        onCheckedChange={(v) => setLow(v === true)}
                    />
                    {t("lowOnly")}
                </Label>
            </div>

            {reviews.isLoading ? (
                <Skeleton className="h-48" />
            ) : (reviews.data?.items.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                    {t("empty")}
                </p>
            ) : (
                <ul className="flex flex-col gap-3">
                    {reviews.data?.items.map((review) => (
                        <li
                            key={review.id}
                            className="flex flex-col gap-1 rounded-xl border border-border/60 p-3"
                        >
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <Rating value={review.rating} />
                                <span className="text-muted-foreground">
                                    {t("about")}
                                </span>
                                <Link
                                    href={`/admin/users/${review.target_id}`}
                                    className="font-medium hover:underline"
                                >
                                    {review.target_name}
                                </Link>
                                <span className="text-muted-foreground">
                                    · {t("by")}
                                </span>
                                <Link
                                    href={`/admin/users/${review.author_id}`}
                                    className="hover:underline"
                                >
                                    {review.author_name}
                                </Link>
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {f.day(review.created_at)}
                                </span>
                            </div>
                            {review.text && (
                                <p className="text-sm">{review.text}</p>
                            )}
                            {isAdmin && (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    className="self-start text-destructive"
                                    onClick={() => setDeleteId(review.id)}
                                >
                                    <Trash2 data-icon="inline-start" />
                                    {t("delete")}
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            <ReasonDialog
                open={deleteId !== null}
                onOpenChange={(open) => !open && setDeleteId(null)}
                title={t("deleteTitle")}
                hint={t("deleteHint")}
                action={t("delete")}
                pending={remove.isPending}
                onConfirm={(reason) => remove.mutate(reason)}
            />
        </Panel>
    );
}

function Safety() {
    const t = useTranslations("admin.content");
    const f = useFormat();

    const safety = useQuery({
        queryKey: ["admin", "safety"],
        queryFn: () => api<{ items: SosEvent[] }>("/admin/safety"),
    });

    return (
        <Panel title={t("tabs.safety")} hint={t("safetyHint")}>
            {safety.isLoading ? (
                <Skeleton className="h-32" />
            ) : (safety.data?.items.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                    {t("safetyEmpty")}
                </p>
            ) : (
                <ul className="flex flex-col gap-2">
                    {safety.data?.items.map((event) => (
                        <li
                            key={event.id}
                            className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm"
                        >
                            <Siren className="size-4 text-destructive" />
                            <span className="font-medium">
                                {f.stamp(event.created_at)}
                            </span>
                            <Link
                                href={`/admin/users/${event.user_id}`}
                                className="hover:underline"
                            >
                                {event.user_name}
                            </Link>
                            {event.phone && (
                                <a
                                    href={`tel:${event.phone}`}
                                    className="text-muted-foreground hover:underline"
                                >
                                    {event.phone}
                                </a>
                            )}
                            <span className="text-muted-foreground">
                                {event.origin_label} → {event.dest_label}
                            </span>
                            <span className="ml-auto flex gap-2">
                                <Button asChild size="sm" variant="ghost">
                                    <Link href={`/trips/${event.trip_id}`}>
                                        {t("openTrip")}
                                    </Link>
                                </Button>
                                <Button asChild size="sm" variant="ghost">
                                    <a
                                        href={`https://www.openstreetmap.org/?mlat=${event.lat}&mlon=${event.lon}#map=15/${event.lat}/${event.lon}`}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        <MapPin data-icon="inline-start" />
                                        {t("openMap")}
                                    </a>
                                </Button>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </Panel>
    );
}
