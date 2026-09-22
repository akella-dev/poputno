"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
    Check,
    CircleStop,
    MessageCircle,
    Phone,
    Play,
    Radio,
    X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Rating } from "@/components/rating";
import { StopLine } from "@/components/stop-line";
import { BookingStatusBadge } from "@/components/trip/status";
import { UserAvatar } from "@/components/user-avatar";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { Booking, Trip } from "@/lib/types";

/** Водитель: управление поездкой и попутчиками. */
export function DriverPanel({
    trip,
    bookings,
}: {
    trip: Trip;
    bookings: Booking[];
}) {
    const t = useTranslations("driver");
    const f = useFormat();
    const errorText = useErrorText();
    const client = useQueryClient();
    const router = useRouter();
    const refresh = () =>
        client.invalidateQueries({ queryKey: ["trip", trip.id] });

    const lifecycle = useMutation({
        mutationFn: (action: "start" | "finish" | "cancel") =>
            api(`/trips/${trip.id}/${action}`, { method: "POST" }).then(
                () => action,
            ),
        onSuccess: (action) => {
            void refresh();
            if (action === "start") router.push(`/live/${trip.id}`);
            if (action === "finish") toast.success(t("finished"));
            if (action === "cancel") toast(t("cancelled"));
        },
        onError: (e) => toast.error(errorText(e)),
    });
    const decide = useMutation({
        mutationFn: ({
            id,
            action,
        }: {
            id: string;
            action: "confirm" | "reject";
        }) =>
            api(`/bookings/${id}/${action}`, { method: "POST" }).then(
                () => action,
            ),
        onSuccess: (action) => {
            void refresh();
            toast.success(t(action === "confirm" ? "confirmed" : "rejected"));
        },
        onError: (e) => toast.error(errorText(e)),
    });

    const pending = bookings.filter((b) => b.status === "pending");
    const others = bookings.filter((b) => b.status !== "pending");

    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-brand/30 bg-card/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-medium">{t("title")}</span>
                <span className="text-sm text-muted-foreground">
                    {t("free", {
                        free: f.seats(trip.seats_free),
                        total: trip.seats_total,
                    })}
                </span>
            </div>
            <div className="flex flex-wrap gap-2">
                {trip.status === "published" && (
                    <Button
                        onClick={() => lifecycle.mutate("start")}
                        disabled={lifecycle.isPending}
                    >
                        <Play data-icon="inline-start" />
                        {t("start")}
                    </Button>
                )}
                {trip.status === "in_progress" && (
                    <>
                        <Button asChild>
                            <Link href={`/live/${trip.id}`}>
                                <Radio data-icon="inline-start" />
                                {t("live")}
                            </Link>
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => lifecycle.mutate("finish")}
                            disabled={lifecycle.isPending}
                        >
                            <CircleStop data-icon="inline-start" />
                            {t("finish")}
                        </Button>
                    </>
                )}
                {trip.status === "published" && (
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button
                                variant="ghost"
                                className="text-destructive"
                            >
                                {t("cancel")}
                            </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>
                                    {t("cancelTitle")}
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                    {t("cancelText")}
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>
                                    {t("keep")}
                                </AlertDialogCancel>
                                <AlertDialogAction
                                    onClick={() => lifecycle.mutate("cancel")}
                                >
                                    {t("cancel")}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                )}
            </div>

            {bookings.length === 0 && (
                <p className="text-sm text-muted-foreground">
                    {t("noBookings")}
                </p>
            )}
            {pending.length > 0 && (
                <span className="text-sm font-medium">{t("awaiting")}</span>
            )}
            {[...pending, ...others].map((b) => (
                <div
                    key={b.id}
                    className="flex flex-col gap-3 rounded-xl border border-border/60 bg-background/40 p-4"
                >
                    <div className="flex items-center gap-2">
                        <UserAvatar
                            name={b.passenger.name}
                            seed={b.passenger.avatar_seed}
                            src={b.passenger.avatar_url}
                            size="sm"
                        />
                        <Link
                            href={`/users/${b.passenger.id}`}
                            className="text-sm font-medium hover:underline"
                        >
                            {b.passenger.name}
                        </Link>
                        <Rating value={b.passenger.rating} />
                        <span className="ml-auto">
                            <BookingStatusBadge status={b.status} />
                        </span>
                    </div>
                    <div className="flex flex-col gap-1.5 text-sm">
                        <div className="flex gap-3">
                            <span className="w-12 font-medium tabular-nums">
                                {f.time(b.pickup.at)}
                            </span>
                            <StopLine
                                label={b.pickup.label}
                                kind={b.pickup.kind}
                                walkS={0}
                                access="walk"
                                direction="to"
                            />
                        </div>
                        <div className="flex gap-3">
                            <span className="w-12 font-medium tabular-nums">
                                {f.time(b.dropoff.at)}
                            </span>
                            <StopLine
                                label={b.dropoff.label}
                                kind={b.dropoff.kind}
                                walkS={0}
                                access="walk"
                                direction="from"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{f.seats(b.seats)}</span>
                        <span>
                            {t("detour", { time: f.minutes(b.detour_s) })}
                        </span>
                        <span className="font-medium text-foreground">
                            {f.price(b.price)}
                        </span>
                        {b.passenger.phone && (
                            <a
                                href={`tel:${b.passenger.phone}`}
                                className="flex items-center gap-1 text-brand"
                            >
                                <Phone className="size-3" /> {b.passenger.phone}
                            </a>
                        )}
                    </div>
                    {b.message && (
                        <p className="rounded-lg bg-muted/40 p-2 text-sm">
                            {t("quote", { text: b.message })}
                        </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                        {b.status === "pending" && (
                            <>
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        decide.mutate({
                                            id: b.id,
                                            action: "confirm",
                                        })
                                    }
                                    disabled={decide.isPending}
                                >
                                    <Check data-icon="inline-start" />
                                    {t("accept")}
                                </Button>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                        decide.mutate({
                                            id: b.id,
                                            action: "reject",
                                        })
                                    }
                                    disabled={decide.isPending}
                                >
                                    <X data-icon="inline-start" />
                                    {t("reject")}
                                </Button>
                            </>
                        )}
                        <Button asChild size="sm" variant="outline">
                            <Link
                                href={`/messages?trip=${trip.id}&passenger=${b.passenger.id}`}
                            >
                                <MessageCircle data-icon="inline-start" />
                                {t("chat")}
                            </Link>
                        </Button>
                    </div>
                </div>
            ))}
        </div>
    );
}
