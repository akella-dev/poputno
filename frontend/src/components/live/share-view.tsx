"use client";

import { useQuery } from "@tanstack/react-query";
import { CarFront, Clock, Radio } from "lucide-react";
import { useTranslations } from "next-intl";

import { LiveMap } from "@/components/map/lazy";
import { useLive } from "@/components/live/use-live";
import { Logo } from "@/components/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { Point } from "@/lib/types";

type Shared = {
    trip_id: string;
    status: string;
    route: string;
    origin: Point;
    dest: Point;
    departure_at: string;
    arrival_at: string;
    polyline: string;
    driver: string;
    car: string;
    sharer: string;
};

/** Публичный просмотр по ссылке «где я»: без входа, только карта и главное. */
export function ShareView({ token }: { token: string }) {
    const t = useTranslations("share");
    const f = useFormat();
    const { data, isLoading, error } = useQuery({
        queryKey: ["share", token],
        queryFn: () => api<{ share: Shared }>(`/share/${token}`),
    });
    const live = useLive(data ? { token } : null);

    if (isLoading) return <Skeleton className="m-4 h-[70vh] rounded-2xl" />;
    if (error || !data) {
        return (
            <p className="m-auto p-8 text-center text-sm text-muted-foreground">
                {t("invalid")}
            </p>
        );
    }
    const s = data.share;

    return (
        <div className="relative flex-1">
            <div className="absolute inset-0">
                <LiveMap
                    polyline={s.polyline}
                    origin={s.origin}
                    dest={s.dest}
                    track={live.track}
                    position={live.position}
                    stops={[]}
                    follow
                />
            </div>
            <div className="absolute inset-x-0 top-0 p-3 sm:max-w-sm">
                <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-background/85 p-4 shadow-2xl backdrop-blur-xl">
                    <Logo />
                    <p className="text-sm">
                        {t.rich("sharing", {
                            name: s.sharer,
                            route: s.route,
                            b: (chunks) => <b>{chunks}</b>,
                        })}
                    </p>
                    <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
                        <span className="flex items-center gap-2">
                            <CarFront className="size-4" />{" "}
                            {t("car", { car: s.car, driver: s.driver })}
                        </span>
                        <span className="flex items-center gap-2">
                            <Clock className="size-4" />{" "}
                            {t("times", {
                                day: f.relativeDay(s.departure_at),
                                departure: f.time(s.departure_at),
                                arrival: f.time(s.arrival_at),
                            })}
                        </span>
                        {live.eta && (
                            <span className="flex items-center gap-2 text-foreground">
                                <Radio className="size-4 text-brand" />{" "}
                                {t("eta", {
                                    time: f.duration(live.eta.arrivalS),
                                })}
                            </span>
                        )}
                        {s.status !== "in_progress" && !live.position && (
                            <span>{t("notStarted")}</span>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
