"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Phone, Radio, Timer, Zap } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { StopLine } from "@/components/stop-line";
import { BookingStatusBadge } from "@/components/trip/status";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Link, usePathname } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Booking, Match, Place, Trip } from "@/lib/types";

type Ends = { from: Place; to: Place; seats: number };

/** Бронь для пассажира: вариант из поиска → запрос или мгновенная бронь. */
export function BookingPanel({
    trip,
    match,
    ends,
}: {
    trip: Trip;
    match: Omit<Match, "trip">;
    ends: Ends;
}) {
    const t = useTranslations("booking");
    const f = useFormat();
    const errorText = useErrorText();
    const pathname = usePathname();
    const params = useSearchParams();
    const { data: me } = useMe();
    const client = useQueryClient();
    const [message, setMessage] = useState("");
    const book = useMutation({
        mutationFn: () =>
            api<{ booking: Booking }>(`/trips/${trip.id}/bookings`, {
                method: "POST",
                body: {
                    from: ends.from.point,
                    to: ends.to.point,
                    from_label: ends.from.label,
                    to_label: ends.to.label,
                    from_radius: ends.from.radius_m,
                    to_radius: ends.to.radius_m,
                    seats: ends.seats,
                    pickup: match.pickup.key,
                    dropoff: match.dropoff.key,
                    message: message || undefined,
                },
            }),
        onSuccess: ({ booking }) => {
            const confirmed = booking.status === "confirmed";
            toast.success(t(confirmed ? "booked" : "requested"), {
                description: t(confirmed ? "bookedText" : "requestedText"),
            });
            void client.invalidateQueries({ queryKey: ["trip", trip.id] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-brand/30 bg-linear-to-br from-brand/10 via-card/60 to-card/60 p-5">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <div className="text-sm text-muted-foreground first-letter:uppercase">
                        {t("yourOption", {
                            day: f.relativeDay(match.pickup.at),
                        })}
                    </div>
                    <div className="text-2xl font-semibold tabular-nums">
                        {f.time(match.pickup.at)} → {f.time(match.dropoff.at)}
                    </div>
                </div>
                <div className="text-right">
                    <div className="text-2xl font-semibold tabular-nums">
                        {f.price(match.price.price)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                        {f.seats(ends.seats)}
                    </div>
                </div>
            </div>
            <div className="flex flex-col gap-2">
                <StopLine
                    label={match.pickup.label}
                    near={match.pickup.near}
                    kind={match.pickup.kind}
                    walkS={match.pickup.walk_s}
                    access={match.pickup.access}
                    direction="to"
                />
                <StopLine
                    label={match.dropoff.label}
                    near={match.dropoff.near}
                    kind={match.dropoff.kind}
                    walkS={match.dropoff.walk_s}
                    access={match.dropoff.access}
                    direction="from"
                />
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Timer className="size-3.5" />
                {match.detour_s < 60
                    ? t("noDetour")
                    : t("detour", { time: f.minutes(match.detour_s) })}{" "}
                {t("arrive", { time: f.time(match.arrive_at) })}
            </div>
            {me ? (
                <>
                    <Textarea
                        placeholder={t("messagePlaceholder")}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        rows={2}
                    />
                    <Button
                        size="lg"
                        onClick={() => book.mutate()}
                        disabled={book.isPending}
                    >
                        {book.isPending ? (
                            <Spinner data-icon="inline-start" />
                        ) : trip.instant_booking ? (
                            <Zap data-icon="inline-start" />
                        ) : null}
                        {trip.instant_booking ? t("bookNow") : t("sendRequest")}
                    </Button>
                </>
            ) : (
                <Button asChild size="lg">
                    <Link
                        href={`/login?next=${encodeURIComponent(`${pathname}?${params.toString()}`)}`}
                    >
                        {t("signInToBook")}
                    </Link>
                </Button>
            )}
        </div>
    );
}

/** Уже есть бронь: статус, детали, действия. */
export function MyBookingPanel({
    booking,
    trip,
}: {
    booking: Booking;
    trip: Trip;
}) {
    const t = useTranslations("booking");
    const f = useFormat();
    const errorText = useErrorText();
    const client = useQueryClient();
    const cancel = useMutation({
        mutationFn: () =>
            api(`/bookings/${booking.id}/cancel`, { method: "POST" }),
        onSuccess: () => {
            toast(t("cancelled"));
            void client.invalidateQueries({ queryKey: ["trip", trip.id] });
        },
        onError: (e) => toast.error(errorText(e)),
    });
    const active =
        booking.status === "pending" || booking.status === "confirmed";

    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-brand/30 bg-card/60 p-5">
            <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{t("yours")}</span>
                <BookingStatusBadge status={booking.status} />
            </div>
            <div className="flex flex-col gap-2 text-sm">
                <div className="flex gap-3">
                    <span className="w-12 font-medium tabular-nums">
                        {f.time(booking.pickup.at)}
                    </span>
                    <StopLine
                        label={booking.pickup.label}
                        kind={booking.pickup.kind}
                        walkS={booking.pickup.walk_s}
                        access={booking.pickup.access}
                        direction="to"
                    />
                </div>
                <div className="flex gap-3">
                    <span className="w-12 font-medium tabular-nums">
                        {f.time(booking.dropoff.at)}
                    </span>
                    <StopLine
                        label={booking.dropoff.label}
                        kind={booking.dropoff.kind}
                        walkS={booking.dropoff.walk_s}
                        access={booking.dropoff.access}
                        direction="from"
                    />
                </div>
            </div>
            <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                    {f.seats(booking.seats)}
                </span>
                <span className="font-medium tabular-nums">
                    {f.price(booking.price)}
                </span>
            </div>
            {booking.driver.phone && (
                <a
                    href={`tel:${booking.driver.phone}`}
                    className="flex items-center gap-2 text-sm text-brand"
                >
                    <Phone className="size-4" /> {booking.driver.phone}
                </a>
            )}
            <div className="flex flex-wrap gap-2">
                {trip.status === "in_progress" &&
                    booking.status === "confirmed" && (
                        <Button asChild>
                            <Link href={`/live/${trip.id}`}>
                                <Radio data-icon="inline-start" />
                                {t("whereIsCar")}
                            </Link>
                        </Button>
                    )}
                <Button asChild variant="outline">
                    <Link
                        href={`/messages?trip=${trip.id}&passenger=${booking.passenger.id}`}
                    >
                        {t("messageDriver")}
                    </Link>
                </Button>
                {active && trip.status === "published" && (
                    <Button
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => cancel.mutate()}
                        disabled={cancel.isPending}
                    >
                        {t("cancel")}
                    </Button>
                )}
            </div>
        </div>
    );
}
