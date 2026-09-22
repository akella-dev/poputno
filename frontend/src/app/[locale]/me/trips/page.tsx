"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ScopeTabs } from "@/components/me/scope-tabs";
import { TripRow } from "@/components/me/trip-row";
import { TripStatusBadge } from "@/components/trip/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Trip } from "@/lib/types";

export default function MyTripsPage() {
    const t = useTranslations("myTrips");
    const f = useFormat();
    const { data: me } = useMe();
    const [scope, setScope] = useState<"upcoming" | "past">("upcoming");
    const { data, isLoading } = useQuery({
        queryKey: ["my-trips", scope],
        queryFn: () =>
            api<{ items: Trip[] }>("/me/trips", { query: { scope } }),
        enabled: !!me,
    });

    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
                <ScopeTabs value={scope} onChange={setScope} />
                <Button asChild size="sm">
                    <Link href="/offer">
                        <Plus data-icon="inline-start" />
                        {t("new")}
                    </Link>
                </Button>
            </div>
            {isLoading &&
                Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-24 rounded-2xl" />
                ))}
            {data?.items.length === 0 && (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyTitle>
                            {scope === "upcoming"
                                ? t("emptyUpcoming")
                                : t("emptyPast")}
                        </EmptyTitle>
                        <EmptyDescription>{t("emptyText")}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                        <Button asChild>
                            <Link href="/offer">{t("offer")}</Link>
                        </Button>
                    </EmptyContent>
                </Empty>
            )}
            {data?.items.map((trip) => (
                <TripRow
                    key={trip.id}
                    href={`/trips/${trip.id}`}
                    polyline={trip.polyline}
                    from={trip.origin.label}
                    to={trip.dest.label}
                    at={trip.departure_at}
                    until={trip.arrival_at}
                    right={
                        <>
                            <TripStatusBadge status={trip.status} />
                            <span className="text-sm tabular-nums">
                                {f.price(trip.price)}
                            </span>
                        </>
                    }
                >
                    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {t("occupancy", {
                            taken: trip.seats_total - trip.seats_free,
                            total: trip.seats_total,
                            free: f.seats(trip.seats_free),
                        })}
                        {(trip.pending_count ?? 0) > 0 && (
                            <Badge>
                                {t("pending", {
                                    count: trip.pending_count ?? 0,
                                })}
                            </Badge>
                        )}
                    </span>
                </TripRow>
            ))}
        </div>
    );
}
