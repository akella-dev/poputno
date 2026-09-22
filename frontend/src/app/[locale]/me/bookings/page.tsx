"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ScopeTabs } from "@/components/me/scope-tabs";
import { TripRow } from "@/components/me/trip-row";
import { BookingStatusBadge } from "@/components/trip/status";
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
import type { Booking } from "@/lib/types";

export default function MyBookingsPage() {
    const t = useTranslations("myBookings");
    const f = useFormat();
    const { data: me } = useMe();
    const [scope, setScope] = useState<"upcoming" | "past">("upcoming");
    const { data, isLoading } = useQuery({
        queryKey: ["my-bookings", scope],
        queryFn: () =>
            api<{ items: Booking[] }>("/me/bookings", { query: { scope } }),
        enabled: !!me,
    });

    return (
        <div className="flex flex-col gap-4">
            <ScopeTabs value={scope} onChange={setScope} />
            {isLoading &&
                Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-24 rounded-2xl" />
                ))}
            {data?.items.length === 0 && (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyTitle>{t("empty")}</EmptyTitle>
                        <EmptyDescription>{t("emptyText")}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                        <Button asChild>
                            <Link href="/search">{t("find")}</Link>
                        </Button>
                    </EmptyContent>
                </Empty>
            )}
            {data?.items.map((b) => (
                <TripRow
                    key={b.id}
                    href={`/trips/${b.trip_id}`}
                    polyline={b.polyline}
                    from={b.pickup.label}
                    to={b.dropoff.label}
                    at={b.pickup.at}
                    until={b.dropoff.at}
                    right={
                        <>
                            <BookingStatusBadge status={b.status} />
                            <span className="text-sm tabular-nums">
                                {f.price(b.price)}
                            </span>
                        </>
                    }
                >
                    <span className="text-xs text-muted-foreground">
                        {t("details", {
                            driver: b.driver.name,
                            route: b.route,
                        })}
                        {b.journey_id && ` · ${t("leg", { leg: b.leg ?? 1 })}`}
                        {b.trip_status === "in_progress" &&
                            ` · ${t("onTheWay", { time: f.time(b.pickup.at) })}`}
                    </span>
                </TripRow>
            ))}
        </div>
    );
}
