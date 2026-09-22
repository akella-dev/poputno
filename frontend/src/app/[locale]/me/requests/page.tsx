"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BellRing, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { RideRequest } from "@/lib/types";

export default function MyRequestsPage() {
    const t = useTranslations("myRequests");
    const f = useFormat();
    const { data: me } = useMe();
    const client = useQueryClient();
    const { data, isLoading } = useQuery({
        queryKey: ["my-requests"],
        queryFn: () => api<{ items: RideRequest[] }>("/me/requests"),
        enabled: !!me,
    });
    const close = useMutation({
        mutationFn: (id: string) =>
            api(`/me/requests/${id}`, { method: "DELETE" }),
        onSuccess: () =>
            client.invalidateQueries({ queryKey: ["my-requests"] }),
    });

    return (
        <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t("intro")}</p>
            {isLoading && <Skeleton className="h-24 rounded-2xl" />}
            {data?.items.length === 0 && (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <BellRing />
                        </EmptyMedia>
                        <EmptyTitle>{t("empty")}</EmptyTitle>
                        <EmptyDescription>{t("emptyText")}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent className="flex-row justify-center">
                        <Button asChild>
                            <Link href="/offer?as=passenger">
                                {t("newRequest")}
                            </Link>
                        </Button>
                        <Button asChild variant="ghost">
                            <Link href="/search">{t("toSearch")}</Link>
                        </Button>
                    </EmptyContent>
                </Empty>
            )}
            {data?.items.map((r) => (
                <div
                    key={r.id}
                    className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card/50 p-4"
                >
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-medium">
                                {r.origin.label}{" "}
                                <ArrowRight className="size-3.5 text-muted-foreground" />{" "}
                                {r.dest.label}
                            </span>
                            <span className="text-sm text-muted-foreground first-letter:uppercase">
                                {t("window", {
                                    day: f.relativeDay(r.window_start),
                                    from: f.time(r.window_start),
                                    to: f.time(r.window_end),
                                })}{" "}
                                · {f.seats(r.seats)}
                                {r.estimate && (
                                    <>
                                        {" · "}
                                        {t("estimate", {
                                            price: f.price(r.estimate.price),
                                        })}
                                    </>
                                )}
                            </span>
                            {r.comment && (
                                <span className="text-sm text-pretty text-muted-foreground">
                                    {t("comment", { text: r.comment })}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            <Badge
                                variant={
                                    r.status === "open" ? "default" : "outline"
                                }
                            >
                                {t(`status.${r.status}`)}
                            </Badge>
                            {r.status === "open" && (
                                <Button
                                    size="icon-sm"
                                    variant="ghost"
                                    aria-label={t("close")}
                                    onClick={() => close.mutate(r.id)}
                                >
                                    <X />
                                </Button>
                            )}
                        </div>
                    </div>
                    {r.matches.length > 0 && (
                        <div className="flex flex-col gap-1.5 border-t border-border/50 pt-3">
                            <span className="text-xs text-muted-foreground">
                                {t("found")}
                            </span>
                            {r.matches.map((m) => (
                                <Link
                                    key={m.trip_id}
                                    href={`/trips/${m.trip_id}?${new URLSearchParams(
                                        {
                                            from: `${r.origin.point.lat},${r.origin.point.lon}`,
                                            to: `${r.dest.point.lat},${r.dest.point.lon}`,
                                            from_label: r.origin.label,
                                            to_label: r.dest.label,
                                            from_radius: String(
                                                r.origin.radius_m,
                                            ),
                                            to_radius: String(r.dest.radius_m),
                                            seats: String(r.seats),
                                        },
                                    )}`}
                                    className="flex items-center justify-between rounded-lg bg-brand/10 px-3 py-2 text-sm ring-1 ring-brand/20 hover:bg-brand/15"
                                >
                                    <span className="flex flex-wrap items-center gap-2">
                                        {t("match", {
                                            driver: m.driver,
                                            time: f.time(m.departure_at),
                                        })}
                                        {m.source === "invite" && (
                                            <Badge
                                                variant="secondary"
                                                className="font-normal"
                                            >
                                                {t("invited")}
                                            </Badge>
                                        )}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        {t("detour", {
                                            detour: f.minutes(m.detour_s),
                                        })}{" "}
                                        →
                                    </span>
                                </Link>
                            ))}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}
