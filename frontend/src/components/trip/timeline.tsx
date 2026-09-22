import { CircleDot, Flag, LogIn, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";

import { UserAvatar } from "@/components/user-avatar";
import { useFormat } from "@/lib/format";
import type { Hub, Trip, TripStop } from "@/lib/types";

const at = (departure: string, offset: number) =>
    new Date(new Date(departure).getTime() + offset * 1000).toISOString();

/** Хронология поездки: старт, подтверждённые посадки и высадки, финиш. */
export function TripTimeline({
    trip,
    stops,
    hubs,
}: {
    trip: Trip;
    stops: TripStop[];
    hubs: Hub[];
}) {
    const t = useTranslations("timeline");
    const f = useFormat();
    const items = [
        {
            key: "origin",
            icon: <CircleDot className="size-3.5" />,
            time: trip.departure_at,
            title: trip.origin.label,
            note: t("departure"),
        },
        ...stops.map((s) => ({
            key: s.booking_id + s.type,
            icon:
                s.type === "pickup" ? (
                    <LogIn className="size-3.5" />
                ) : (
                    <LogOut className="size-3.5" />
                ),
            time: at(trip.departure_at, s.offset_s),
            title: s.label,
            note: s.type === "pickup" ? t("pickup") : t("dropoff"),
            passenger: s.passenger,
        })),
        {
            key: "dest",
            icon: <Flag className="size-3.5" />,
            time: trip.arrival_at,
            title: trip.dest.label,
            note: t("arrival"),
        },
    ];
    // Города по пути — без старта и финиша, не больше восьми, равномерно.
    const through = hubs.filter(
        (h) => h.name !== trip.origin.label && h.name !== trip.dest.label,
    );
    const step = Math.max(1, Math.ceil(through.length / 8));
    const shown = through.filter((_, i) => i % step === 0);

    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-border/60 bg-card/50 p-5">
            <span className="font-medium">{t("title")}</span>
            <ol className="relative flex flex-col gap-4 pl-6 before:absolute before:top-2 before:bottom-2 before:left-[0.4rem] before:w-px before:bg-linear-to-b before:from-brand before:to-brand-3">
                {items.map((item) => (
                    <li
                        key={item.key}
                        className="relative flex items-start gap-3"
                    >
                        <span className="absolute -left-6 flex size-3.5 items-center justify-center rounded-full bg-background text-brand ring-2 ring-background">
                            {item.icon}
                        </span>
                        <span className="w-12 shrink-0 text-sm font-medium tabular-nums">
                            {f.time(item.time)}
                        </span>
                        <span className="flex min-w-0 flex-col">
                            <span className="text-sm">{item.title}</span>
                            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                {item.note}
                                {"passenger" in item && item.passenger && (
                                    <>
                                        ·{" "}
                                        <UserAvatar
                                            name={item.passenger.name}
                                            seed={item.passenger.avatar_seed}
                                            src={item.passenger.avatar_url}
                                            size="sm"
                                            className="size-4 text-[8px]"
                                        />{" "}
                                        {item.passenger.name}
                                    </>
                                )}
                            </span>
                        </span>
                    </li>
                ))}
            </ol>
            {shown.length > 0 && (
                <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-border/50 pt-3 text-xs text-muted-foreground">
                    <span>{t("through")}</span>
                    {shown.map((h) => (
                        <span key={h.place_id}>
                            {h.name}{" "}
                            <span className="tabular-nums">
                                {f.time(at(trip.departure_at, h.offset_s))}
                            </span>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}
