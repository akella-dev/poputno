"use client";

import { ArrowRight, Route, Zap } from "lucide-react";
import { useTranslations } from "next-intl";

import { Rating } from "@/components/rating";
import { StopLine } from "@/components/stop-line";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { useFormat } from "@/lib/format";
import type { Match } from "@/lib/types";
import { cn } from "@/lib/utils";

export function MatchCard({
    match,
    active,
    onHover,
    onClick,
}: {
    match: Match;
    active?: boolean;
    onHover?: () => void;
    onClick?: () => void;
}) {
    const t = useTranslations("match");
    const f = useFormat();
    const { trip } = match;
    const ride =
        new Date(match.dropoff.at).getTime() -
        new Date(match.pickup.at).getTime();
    const onTheWay =
        trip.origin.label !== match.pickup.label ||
        trip.dest.label !== match.dropoff.label;

    return (
        <button
            type="button"
            onMouseEnter={onHover}
            onFocus={onHover}
            onClick={onClick}
            className={cn(
                "group flex w-full flex-col gap-3 rounded-2xl border bg-card/60 p-4 text-left transition-all hover:border-brand/50 hover:bg-card",
                active
                    ? "border-brand/60 bg-card ring-2 ring-brand/20"
                    : "border-border/60",
            )}
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                    <span className="text-xl font-semibold tabular-nums">
                        {f.time(match.pickup.at)}
                    </span>
                    <span className="flex flex-col items-center text-[11px] text-muted-foreground">
                        <span>{f.duration(ride / 1000)}</span>
                        <span className="h-px w-16 bg-linear-to-r from-brand-2 to-brand-3" />
                    </span>
                    <span className="text-xl font-semibold tabular-nums">
                        {f.time(match.dropoff.at)}
                    </span>
                </div>
                <div className="text-right">
                    <div className="text-xl font-semibold tabular-nums">
                        {f.price(match.price.price)}
                    </div>
                    {match.price.detour > 0 && (
                        <div className="text-[11px] text-muted-foreground">
                            {t("detourIncluded", {
                                price: f.price(match.price.detour),
                            })}
                        </div>
                    )}
                </div>
            </div>

            <div className="flex flex-col gap-1.5">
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

            <div className="flex flex-wrap gap-1.5">
                {onTheWay && (
                    <Badge variant="secondary" className="gap-1">
                        <Route className="size-3" />
                        {t("onTheWay")} {trip.origin.label}{" "}
                        <ArrowRight className="size-3" /> {trip.dest.label}
                    </Badge>
                )}
                <Badge variant="outline">
                    {match.detour_s < 60
                        ? t("noDetour")
                        : t("detour", { time: f.minutes(match.detour_s) })}
                </Badge>
                <Badge variant="outline">
                    {t("segment", { distance: f.distance(match.segment_m) })}
                </Badge>
            </div>

            <div className="flex items-center gap-2 border-t border-border/50 pt-3 text-sm">
                <UserAvatar
                    name={trip.driver.name}
                    seed={trip.driver.avatar_seed}
                    src={trip.driver.avatar_url}
                    size="sm"
                />
                <span className="font-medium">{trip.driver.name}</span>
                <Rating
                    value={trip.driver.rating}
                    count={trip.driver.reviews_count}
                />
                <span className="truncate text-xs text-muted-foreground">
                    · {trip.car.brand} {trip.car.model}
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    {trip.instant_booking && (
                        <Zap className="size-3 text-brand" />
                    )}
                    {f.seats(trip.seats_free)}
                </span>
            </div>
        </button>
    );
}
