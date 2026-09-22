"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    ArrowLeft,
    Copy,
    Crosshair,
    Gauge,
    LocateFixed,
    Play,
    Share2,
    ShieldAlert,
    Square,
    TimerReset,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { LiveMap } from "@/components/map/lazy";
import { useLive } from "@/components/live/use-live";
import { TripStatusBadge } from "@/components/trip/status";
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
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getPathname, Link } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useRequireMe } from "@/lib/session";
import { getSocket } from "@/lib/socket";
import type { TripDetails } from "@/lib/types";
import { cn } from "@/lib/utils";

export function LiveView({ id }: { id: string }) {
    const t = useTranslations("live");
    const f = useFormat();
    const locale = useLocale();
    const errorText = useErrorText();
    const me = useRequireMe();
    const client = useQueryClient();
    const { data, isLoading, refetch } = useQuery({
        queryKey: ["trip", id, "live"],
        queryFn: () => api<TripDetails>(`/trips/${id}`),
        enabled: !!me,
    });
    const live = useLive(me && data ? { tripId: id } : null);
    const [follow, setFollow] = useState(true);
    const [sharing, setSharing] = useState(false);
    const [speed, setSpeed] = useState("30");
    const [shareUrl, setShareUrl] = useState<string | null>(null);
    const watchId = useRef<number | null>(null);

    const isDriver = !!data?.is_driver;
    const trip = data?.trip;

    useEffect(() => {
        const socket = getSocket();
        const reload = (p: { trip_id?: string }) =>
            p.trip_id === id && void refetch();
        socket.on("trip.updated", reload);
        return () => {
            socket.off("trip.updated", reload);
        };
    }, [id, refetch]);

    useEffect(() => {
        if (live.sos)
            toast.error(t("sosFrom", { name: live.sos.name }), {
                description: t("sosFromText"),
                duration: 20_000,
            });
    }, [live.sos, t]);

    // Водитель делится геопозицией: каждое обновление — в сокет.
    useEffect(() => {
        if (!sharing || !navigator.geolocation) return;
        watchId.current = navigator.geolocation.watchPosition(
            (pos) =>
                getSocket().emit("location", {
                    tripId: id,
                    lat: pos.coords.latitude,
                    lon: pos.coords.longitude,
                    speed: pos.coords.speed,
                    heading: pos.coords.heading,
                    accuracy: pos.coords.accuracy,
                }),
            () => {
                toast.error(t("noGeo"));
                setSharing(false);
            },
            { enableHighAccuracy: true, maximumAge: 5000 },
        );
        return () => {
            if (watchId.current !== null)
                navigator.geolocation.clearWatch(watchId.current);
        };
    }, [sharing, id, t]);

    const lifecycle = useMutation({
        mutationFn: (action: "start" | "finish") =>
            api(`/trips/${id}/${action}`, { method: "POST" }),
        onSuccess: () => {
            void refetch();
            void client.invalidateQueries({ queryKey: ["trip", id] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    const share = useMutation({
        mutationFn: () =>
            api<{ path: string }>(`/trips/${id}/share`, { method: "POST" }),
        // Ссылка — на языке того, кто делится: близкие, скорее всего, говорят на нём же.
        onSuccess: ({ path }) =>
            setShareUrl(
                `${window.location.origin}${getPathname({ href: path, locale })}`,
            ),
        onError: (e) => toast.error(errorText(e)),
    });

    const sos = useMutation({
        mutationFn: async () => {
            const point = await new Promise<{
                lat: number;
                lon: number;
            } | null>((resolve) => {
                if (!navigator.geolocation)
                    return resolve(
                        live.position
                            ? { lat: live.position.lat, lon: live.position.lon }
                            : null,
                    );
                navigator.geolocation.getCurrentPosition(
                    (p) =>
                        resolve({
                            lat: p.coords.latitude,
                            lon: p.coords.longitude,
                        }),
                    () =>
                        resolve(
                            live.position
                                ? {
                                      lat: live.position.lat,
                                      lon: live.position.lon,
                                  }
                                : null,
                        ),
                    { timeout: 4000 },
                );
            });
            return api<{ contacts: number }>(`/trips/${id}/sos`, {
                method: "POST",
                body: point ? { point } : {},
            });
        },
        onSuccess: ({ contacts }) =>
            toast.success(t("sosSent"), {
                description:
                    contacts > 0
                        ? t("sosSentText", { count: contacts })
                        : t("sosNoContacts"),
                duration: 15_000,
            }),
        onError: (e) => toast.error(errorText(e)),
    });

    function simulate(start: boolean) {
        getSocket().emit(
            start ? "sim:start" : "sim:stop",
            { tripId: id, speed: Number(speed) },
            (res: { ok: boolean; error?: string }) => {
                if (!res.ok)
                    toast.error(
                        res.error === "not_started"
                            ? t("startFirst")
                            : t("failed"),
                    );
            },
        );
    }

    if (isLoading || !data || !trip)
        return <Skeleton className="m-4 h-[70vh] rounded-2xl" />;
    if (live.joined && !live.joined.ok) {
        return (
            <div className="mx-auto max-w-md p-8 text-center text-sm text-muted-foreground">
                {t("forbidden")}
                <Button asChild variant="outline" className="mt-4">
                    <Link href={`/trips/${id}`}>{t("toTrip")}</Link>
                </Button>
            </div>
        );
    }

    const myStops = data.stops.filter((s) => s.passenger.id === me?.id);
    const nextStop = live.eta?.stops[0];
    const myPickup = live.eta?.stops.find(
        (s) => s.passengerId === me?.id && s.type === "pickup",
    );
    const myDropoff = live.eta?.stops.find(
        (s) => s.passengerId === me?.id && s.type === "dropoff",
    );

    return (
        <div className="relative flex-1">
            <div className="absolute inset-0">
                <LiveMap
                    polyline={trip.polyline}
                    origin={trip.origin.point}
                    dest={trip.dest.point}
                    track={live.track}
                    position={live.position}
                    follow={follow}
                    stops={data.stops.map((s) => ({
                        key: s.booking_id + s.type,
                        point: s.point,
                        kind: s.kind ?? "door",
                        type: s.type,
                        label: t(
                            s.type === "pickup" ? "yourPickup" : "yourDropoff",
                        ),
                        mine: s.passenger.id === me?.id,
                    }))}
                />
            </div>

            <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-3 p-3 sm:max-w-md">
                <div className="pointer-events-auto flex flex-col gap-3 rounded-2xl border border-border/60 bg-background/85 p-4 shadow-2xl backdrop-blur-xl">
                    <div className="flex items-center gap-2">
                        <Button
                            asChild
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("back")}
                        >
                            <Link href={`/trips/${id}`}>
                                <ArrowLeft />
                            </Link>
                        </Button>
                        <span className="truncate font-medium">
                            {trip.origin.label} → {trip.dest.label}
                        </span>
                        <span className="ml-auto">
                            <TripStatusBadge status={trip.status} />
                        </span>
                    </div>

                    {trip.status === "published" && (
                        <p className="text-sm text-muted-foreground">
                            {isDriver
                                ? t("notStartedDriver")
                                : t("notStartedPassenger", {
                                      time: f.time(trip.departure_at),
                                  })}
                        </p>
                    )}

                    {trip.status === "in_progress" && !live.position && (
                        <p className="text-sm text-muted-foreground">
                            {t("waitingPoint")}
                        </p>
                    )}

                    {live.eta && (
                        <div className="grid grid-cols-2 gap-2">
                            {isDriver ? (
                                nextStop ? (
                                    <Metric
                                        label={t(
                                            nextStop.type === "pickup"
                                                ? "nextPickup"
                                                : "nextDropoff",
                                            { label: nextStop.label },
                                        )}
                                        value={
                                            nextStop.etaS < 60
                                                ? t("here")
                                                : t("in", {
                                                      time: f.minutes(
                                                          nextStop.etaS,
                                                      ),
                                                  })
                                        }
                                        accent
                                    />
                                ) : (
                                    <Metric label={t("noStops")} value="—" />
                                )
                            ) : myPickup ? (
                                <Metric
                                    label={t("carAtPickup")}
                                    value={
                                        myPickup.etaS < 60
                                            ? t("arriving")
                                            : t("in", {
                                                  time: f.minutes(
                                                      myPickup.etaS,
                                                  ),
                                              })
                                    }
                                    accent
                                />
                            ) : myDropoff ? (
                                <Metric
                                    label={t("toDropoff")}
                                    value={f.duration(myDropoff.etaS)}
                                    accent
                                />
                            ) : (
                                <Metric
                                    label={t("toFinish")}
                                    value={f.duration(live.eta.arrivalS)}
                                    accent
                                />
                            )}
                            <Metric
                                label={
                                    live.eta.delayS > 300
                                        ? t("late")
                                        : live.eta.delayS < -300
                                          ? t("early")
                                          : t("schedule")
                                }
                                value={
                                    Math.abs(live.eta.delayS) > 300
                                        ? f.minutes(Math.abs(live.eta.delayS))
                                        : t("onTime")
                                }
                            />
                            <Metric
                                label={t("toFinish")}
                                value={f.duration(live.eta.arrivalS)}
                            />
                            <Metric
                                label={t("speed")}
                                value={
                                    live.position?.speed
                                        ? t("kmh", {
                                              speed: Math.round(
                                                  live.position.speed * 3.6,
                                              ),
                                          })
                                        : "—"
                                }
                            />
                        </div>
                    )}
                    {live.eta && live.eta.offRouteM > 2000 && (
                        <p className="text-xs text-brand-3">
                            {t("offRoute", {
                                km: Math.round(live.eta.offRouteM / 1000),
                            })}
                        </p>
                    )}

                    {!isDriver && myStops.length === 0 && (
                        <p className="text-xs text-muted-foreground">
                            {t("participant")}
                        </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => share.mutate()}
                            disabled={share.isPending}
                        >
                            <Share2 data-icon="inline-start" />
                            {t("shareLink")}
                        </Button>
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button size="sm" variant="destructive">
                                    <ShieldAlert data-icon="inline-start" />
                                    SOS
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>
                                        {t("sosTitle")}
                                    </AlertDialogTitle>
                                    <AlertDialogDescription>
                                        {t("sosText")}
                                    </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>
                                        {t("cancel")}
                                    </AlertDialogCancel>
                                    <AlertDialogAction
                                        onClick={() => sos.mutate()}
                                    >
                                        {t("sendSos")}
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                            <Crosshair className="size-3.5" />
                            {t("follow")}
                            <Switch
                                checked={follow}
                                onCheckedChange={setFollow}
                            />
                        </label>
                    </div>
                </div>

                {isDriver && (
                    <div className="pointer-events-auto flex flex-col gap-3 rounded-2xl border border-brand/30 bg-background/85 p-4 shadow-2xl backdrop-blur-xl">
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
                                <label className="flex items-center justify-between gap-3 text-sm">
                                    <span className="flex items-center gap-2">
                                        <LocateFixed className="size-4 text-brand" />
                                        {t("shareLocation")}
                                    </span>
                                    <Switch
                                        checked={sharing}
                                        onCheckedChange={(on) => {
                                            if (on && !navigator.geolocation) {
                                                toast.error(t("noGeoSupport"));
                                                return;
                                            }
                                            setSharing(on);
                                        }}
                                    />
                                </label>
                                <div className="flex flex-col gap-2 rounded-xl bg-muted/40 p-3">
                                    <span className="flex items-center gap-2 text-sm">
                                        <Gauge className="size-4 text-brand-2" />
                                        {t("demo")}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <ToggleGroup
                                            type="single"
                                            size="sm"
                                            variant="outline"
                                            value={speed}
                                            onValueChange={(v) =>
                                                v && setSpeed(v)
                                            }
                                        >
                                            {["10", "30", "60", "120"].map(
                                                (s) => (
                                                    <ToggleGroupItem
                                                        key={s}
                                                        value={s}
                                                    >
                                                        ×{s}
                                                    </ToggleGroupItem>
                                                ),
                                            )}
                                        </ToggleGroup>
                                        {live.simulating ? (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => simulate(false)}
                                            >
                                                <Square data-icon="inline-start" />
                                                {t("stop")}
                                            </Button>
                                        ) : (
                                            <Button
                                                size="sm"
                                                onClick={() => simulate(true)}
                                            >
                                                <Play data-icon="inline-start" />
                                                {t("go")}
                                            </Button>
                                        )}
                                    </div>
                                </div>
                                <Button
                                    variant="outline"
                                    onClick={() => lifecycle.mutate("finish")}
                                    disabled={lifecycle.isPending}
                                >
                                    <TimerReset data-icon="inline-start" />
                                    {t("finish")}
                                </Button>
                            </>
                        )}
                    </div>
                )}
            </div>

            <Dialog
                open={!!shareUrl}
                onOpenChange={(open) => !open && setShareUrl(null)}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t("shareTitle")}</DialogTitle>
                        <DialogDescription>{t("shareText")}</DialogDescription>
                    </DialogHeader>
                    <div className="flex gap-2">
                        <Input
                            readOnly
                            value={shareUrl ?? ""}
                            onFocus={(e) => e.target.select()}
                        />
                        <Button
                            variant="outline"
                            size="icon"
                            aria-label={t("copy")}
                            onClick={() => {
                                void navigator.clipboard?.writeText(
                                    shareUrl ?? "",
                                );
                                toast.success(t("copied"));
                            }}
                        >
                            <Copy />
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function Metric({
    label,
    value,
    accent,
}: {
    label: string;
    value: string;
    accent?: boolean;
}) {
    return (
        <div
            className={cn(
                "flex flex-col gap-0.5 rounded-xl p-2.5",
                accent ? "bg-brand/15 ring-1 ring-brand/25" : "bg-muted/40",
            )}
        >
            <span className="truncate text-[11px] text-muted-foreground">
                {label}
            </span>
            <span className="text-base font-semibold tabular-nums">
                {value}
            </span>
        </div>
    );
}
