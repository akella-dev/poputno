"use client";

import {
    ArrowRight,
    Clock,
    Footprints,
    Route as RouteIcon,
    Sparkles,
    Timer,
    UserPlus,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Rating } from "@/components/rating";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import type { RequestOffer, Trip } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Гибкий по месту — тот, кто готов отойти от точки дальше пешего радиуса. */
const FLEX_RADIUS_M = 2000;
const FLEX_WINDOW_H = 4;

/**
 * Запрос попутчика глазами водителя. Денежной ставки здесь нет намеренно:
 * компенсация — расчётная, а наверх список поднимает `fit` (крюк, общий путь,
 * гибкость, репутация), а не доплата.
 */
export function RequestCard({
    offer,
    routeDistanceM,
    best,
    active,
    trips,
    createHref,
    pending,
    onHover,
    onInvite,
}: {
    offer: RequestOffer;
    routeDistanceM: number;
    best: boolean;
    active: boolean;
    trips: Trip[];
    createHref: string;
    pending: boolean;
    onHover: () => void;
    onInvite: (tripId: string) => void;
}) {
    const t = useTranslations("driverSearch");
    const f = useFormat();
    const { passenger } = offer;
    const flexWindow = offer.window_h >= FLEX_WINDOW_H;
    const flexPlace =
        Math.max(offer.origin.radius_m, offer.dest.radius_m) >= FLEX_RADIUS_M;

    return (
        <article
            onMouseEnter={onHover}
            className={cn(
                "flex flex-col gap-3 rounded-2xl border border-border/60 bg-card/50 p-4 transition-colors",
                active && "border-brand/40 bg-card",
            )}
        >
            <div className="flex items-start gap-3">
                <UserAvatar
                    name={passenger.name}
                    seed={passenger.avatar_seed}
                    src={passenger.avatar_url}
                    size="md"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{passenger.name}</span>
                        <Rating
                            value={passenger.rating}
                            count={passenger.reviews_count || undefined}
                        />
                        {best && (
                            <Badge variant="secondary" className="gap-1">
                                <Sparkles className="size-3 text-brand" />
                                {t("best")}
                            </Badge>
                        )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                        {t("rides", { count: passenger.rides })}
                    </span>
                </div>
                <div className="flex flex-col items-end">
                    <span
                        className="text-lg font-semibold tabular-nums"
                        title={t("compensationHint")}
                    >
                        {t("compensation", { price: f.price(offer.price) })}
                    </span>
                    <span className="text-xs text-muted-foreground">
                        {f.seats(offer.seats)}
                    </span>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-medium">{offer.origin.label}</span>
                <ArrowRight className="size-3.5 text-muted-foreground" />
                <span className="font-medium">{offer.dest.label}</span>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant="outline" className="gap-1 font-normal">
                    <Clock className="size-3" />
                    {t("window", {
                        from: f.time(offer.window_start),
                        to: f.time(offer.window_end),
                    })}
                </Badge>
                <Badge variant="outline" className="gap-1 font-normal">
                    <Timer className="size-3" />
                    {offer.pickup_s < 300
                        ? t("atStart")
                        : t("pickupAt", { time: f.duration(offer.pickup_s) })}
                </Badge>
                <Badge variant="outline" className="gap-1 font-normal">
                    <RouteIcon className="size-3" />
                    {offer.detour_m < 500
                        ? t("onRoute")
                        : t("detour", { distance: f.distance(offer.detour_m) })}
                </Badge>
                {flexWindow && (
                    <Badge variant="secondary" className="gap-1 font-normal">
                        <Clock className="size-3" />
                        {t("flexWindow")}
                    </Badge>
                )}
                {flexPlace && (
                    <Badge variant="secondary" className="gap-1 font-normal">
                        <Footprints className="size-3" />
                        {t("flexPlace")}
                    </Badge>
                )}
            </div>

            {offer.comment && (
                <p className="border-l-2 border-border/70 pl-3 text-sm text-pretty text-muted-foreground">
                    {offer.comment}
                </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                    {t("together", {
                        distance: f.distance(offer.share * routeDistanceM),
                    })}
                </span>
                {trips.length === 0 ? (
                    <Button asChild size="sm" variant="outline">
                        <Link href={createHref}>{t("createTrip")}</Link>
                    </Button>
                ) : trips.length === 1 ? (
                    <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => onInvite(trips[0].id)}
                    >
                        {pending ? (
                            <Spinner data-icon="inline-start" />
                        ) : (
                            <UserPlus data-icon="inline-start" />
                        )}
                        {t("invite")}
                    </Button>
                ) : (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button size="sm" disabled={pending}>
                                <UserPlus data-icon="inline-start" />
                                {t("invite")}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {trips.map((trip) => (
                                <DropdownMenuItem
                                    key={trip.id}
                                    onSelect={() => onInvite(trip.id)}
                                >
                                    {t("inviteInto", {
                                        time: f.time(trip.departure_at),
                                    })}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        </article>
    );
}
