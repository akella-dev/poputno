"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { BookingPanel, MyBookingPanel } from "@/components/trip/booking-panel";
import { DriverCard } from "@/components/trip/driver-card";
import { DriverPanel } from "@/components/trip/driver-panel";
import { PriceBreakdown } from "@/components/trip/price-breakdown";
import { ReviewPanel } from "@/components/trip/review-panel";
import { TripStatusBadge } from "@/components/trip/status";
import { TripTimeline } from "@/components/trip/timeline";
import { TripMap } from "@/components/map/lazy";
import { WeatherPanel } from "@/components/trip/weather-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { api, ApiError } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { tripEnds, tripQuery } from "@/lib/search-params";
import { useMe } from "@/lib/session";
import { getSocket } from "@/lib/socket";
import type { TripDetails, WeatherPoint } from "@/lib/types";

export function TripView({ id }: { id: string }) {
    const t = useTranslations("trip");
    const f = useFormat();
    const params = useSearchParams();
    const { data: me } = useMe();
    const [weather, setWeather] = useState<WeatherPoint[]>([]);
    const ends = useMemo(
        () => tripEnds(new URLSearchParams(params.toString())),
        [params],
    );

    const { data, error, isLoading, refetch } = useQuery({
        queryKey: ["trip", id, ends && params.toString(), me?.id],
        queryFn: () =>
            api<TripDetails>(`/trips/${id}`, { query: tripQuery(ends) }),
        // Данные уже пришли с сервера страницы; ключ меняется, когда станет
        // известен зритель, — показываем прежние, а не скелетон.
        placeholderData: keepPreviousData,
        staleTime: 15_000,
    });

    // Брони и маршрут меняются у всех участников сразу — слушаем комнату поездки.
    useEffect(() => {
        if (!me || !data || (!data.is_driver && !data.my_booking)) return;
        const socket = getSocket();
        const reload = (p: { trip_id?: string }) =>
            p.trip_id === id && void refetch();
        socket.emit("trip:join", { tripId: id });
        socket.on("booking.changed", reload);
        socket.on("trip.updated", reload);
        return () => {
            socket.off("booking.changed", reload);
            socket.off("trip.updated", reload);
            socket.emit("trip:leave", { tripId: id });
        };
    }, [me, data?.is_driver, data?.my_booking?.id, id, refetch]); // eslint-disable-line react-hooks/exhaustive-deps

    if (isLoading) {
        return (
            <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,38rem)_1fr]">
                <div className="flex flex-col gap-4">
                    <Skeleton className="h-24 rounded-2xl" />
                    <Skeleton className="h-64 rounded-2xl" />
                    <Skeleton className="h-48 rounded-2xl" />
                </div>
                <Skeleton className="hidden rounded-2xl lg:block" />
            </div>
        );
    }
    if (error || !data) {
        return (
            <div className="mx-auto w-full max-w-xl p-8">
                <Alert variant="destructive">
                    <AlertTitle>
                        {error instanceof ApiError && error.status === 404
                            ? t("notFound")
                            : t("loadFailed")}
                    </AlertTitle>
                    <AlertDescription>{t("notFoundText")}</AlertDescription>
                </Alert>
                <Button asChild variant="outline" className="mt-4">
                    <Link href="/search">{t("toSearch")}</Link>
                </Button>
            </div>
        );
    }

    const { trip } = data;
    const isParticipant = data.is_driver || !!data.my_booking;
    const canBook =
        !data.is_driver && !data.my_booking && trip.status === "published";
    const backHref = ends ? `/search?${params.toString()}` : "/search";

    return (
        <div className="grid flex-1 lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:flex-none lg:grid-cols-[minmax(0,38rem)_1fr] lg:grid-rows-[minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto border-r border-border/60 p-4">
                <div className="flex flex-col gap-2">
                    <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="w-fit text-muted-foreground"
                    >
                        <Link href={backHref}>
                            <ArrowLeft data-icon="inline-start" />
                            {t("back")}
                        </Link>
                    </Button>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span className="first-letter:uppercase">
                            {f.relativeDay(trip.departure_at)}
                        </span>
                        <TripStatusBadge status={trip.status} />
                    </div>
                    <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
                        {trip.origin.label}{" "}
                        <ArrowRight className="size-5 text-muted-foreground" />{" "}
                        {trip.dest.label}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        {f.time(trip.departure_at)} → {f.time(trip.arrival_at)}{" "}
                        · {f.duration(trip.duration_s)} ·{" "}
                        {f.distance(trip.distance_m)}
                        {trip.toll_m > 0 &&
                            ` · ${t("toll", { distance: f.distance(trip.toll_m) })}`}
                    </p>
                </div>

                {canBook && data.match && ends && (
                    <BookingPanel trip={trip} match={data.match} ends={ends} />
                )}
                {canBook && ends && !data.match && (
                    <Alert>
                        <AlertTitle>{t("notOnWay")}</AlertTitle>
                        <AlertDescription>{t("notOnWayText")}</AlertDescription>
                    </Alert>
                )}
                {canBook && !ends && (
                    <Alert>
                        <AlertTitle>{t("wantToGo")}</AlertTitle>
                        <AlertDescription>{t("wantToGoText")}</AlertDescription>
                    </Alert>
                )}
                {data.my_booking && (
                    <MyBookingPanel booking={data.my_booking} trip={trip} />
                )}
                {data.is_driver && data.bookings && (
                    <DriverPanel trip={trip} bookings={data.bookings} />
                )}
                {trip.status === "completed" && isParticipant && (
                    <ReviewPanel tripId={trip.id} />
                )}

                <TripTimeline trip={trip} stops={data.stops} hubs={data.hubs} />
                <PriceBreakdown
                    cost={trip.cost}
                    tripPrice={trip.price}
                    passenger={
                        canBook
                            ? data.match?.price
                            : data.my_booking?.price_parts
                    }
                />
                {trip.status !== "completed" && trip.status !== "cancelled" && (
                    <WeatherPanel tripId={trip.id} onPoints={setWeather} />
                )}
                <DriverCard
                    trip={trip}
                    chatHref={
                        me && !data.is_driver
                            ? `/messages?trip=${trip.id}&passenger=${me.id}`
                            : null
                    }
                />
            </div>
            <div className="h-[55vh] lg:h-auto">
                <TripMap
                    trip={trip}
                    hubs={data.hubs}
                    stops={data.stops}
                    match={canBook ? data.match : null}
                    ends={canBook ? ends : null}
                    weather={weather}
                />
            </div>
        </div>
    );
}
