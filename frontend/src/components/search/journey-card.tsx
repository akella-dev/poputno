"use client";

import { ArrowRight, Clock, GitBranch } from "lucide-react";
import { useTranslations } from "next-intl";

import { StopLine } from "@/components/stop-line";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { useFormat } from "@/lib/format";
import type { Journey } from "@/lib/types";
import { cn } from "@/lib/utils";

export function JourneyCard({
    journey,
    active,
    onHover,
    onOpenLeg,
}: {
    journey: Journey;
    active?: boolean;
    onHover?: () => void;
    onOpenLeg: (index: number) => void;
}) {
    const t = useTranslations("journey");
    const f = useFormat();
    const total =
        (new Date(journey.arrive_at).getTime() -
            new Date(journey.depart_at).getTime()) /
        1000;
    return (
        <div
            onMouseEnter={onHover}
            className={cn(
                "flex flex-col gap-3 rounded-2xl border bg-card/60 p-4 transition-colors",
                active
                    ? "border-brand-3/60 ring-2 ring-brand-3/20"
                    : "border-border/60",
            )}
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                    <span className="text-xl font-semibold tabular-nums">
                        {f.time(journey.depart_at)}
                    </span>
                    <span className="flex flex-col items-center text-[11px] text-muted-foreground">
                        <span>{f.duration(total)}</span>
                        <span className="h-px w-16 bg-linear-to-r from-brand-3 to-brand" />
                    </span>
                    <span className="text-xl font-semibold tabular-nums">
                        {f.time(journey.arrive_at)}
                    </span>
                </div>
                <div className="text-right text-xl font-semibold tabular-nums">
                    {f.price(journey.price)}
                </div>
            </div>
            <Badge variant="secondary" className="w-fit gap-1">
                <GitBranch className="size-3" />
                {t("transfers", {
                    count: journey.transfers,
                    hubs: journey.hubs.join(", "),
                })}
            </Badge>
            <ol className="flex flex-col gap-2">
                {journey.legs.map((leg, i) => (
                    <li key={leg.trip_id + i} className="flex flex-col gap-2">
                        {leg.wait_s !== undefined && (
                            <div className="flex items-center gap-2 pl-1 text-xs text-muted-foreground">
                                <Clock className="size-3" />{" "}
                                {t("wait", { time: f.minutes(leg.wait_s) })}
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() => onOpenLeg(i)}
                            className="flex flex-col gap-1.5 rounded-xl border border-border/50 bg-background/40 p-3 text-left transition-colors hover:border-brand/40"
                        >
                            <div className="flex items-center gap-2 text-sm">
                                <span className="font-medium tabular-nums">
                                    {f.time(leg.pickup.at)} →{" "}
                                    {f.time(leg.dropoff.at)}
                                </span>
                                <span className="truncate text-xs text-muted-foreground">
                                    {leg.trip.origin.label}{" "}
                                    <ArrowRight className="inline size-3" />{" "}
                                    {leg.trip.dest.label}
                                </span>
                                <span className="ml-auto text-sm tabular-nums">
                                    {f.price(leg.price.price)}
                                </span>
                            </div>
                            <StopLine
                                label={leg.pickup.label}
                                near={leg.pickup.near}
                                kind={leg.pickup.kind}
                                walkS={leg.pickup.walk_s}
                                access={leg.pickup.access}
                                direction="to"
                            />
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <UserAvatar
                                    name={leg.trip.driver.name}
                                    seed={leg.trip.driver.avatar_seed}
                                    src={leg.trip.driver.avatar_url}
                                    size="sm"
                                    className="size-5 text-[9px]"
                                />
                                {leg.trip.driver.name} · {leg.trip.car.brand}{" "}
                                {leg.trip.car.model}
                            </div>
                        </button>
                    </li>
                ))}
            </ol>
        </div>
    );
}
