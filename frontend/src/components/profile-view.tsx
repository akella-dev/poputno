"use client";

import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";

import { Rating } from "@/components/rating";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { PREF_OPTIONS, useFormat, type Pref } from "@/lib/format";
import type { PublicUser, Review } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ProfileView({ id }: { id: string }) {
    const t = useTranslations("userProfile");
    const f = useFormat();
    const { data, isLoading, error } = useQuery({
        queryKey: ["user", id],
        queryFn: () =>
            api<{ user: PublicUser; reviews: Review[] }>(`/users/${id}`),
    });
    if (isLoading)
        return (
            <Skeleton className="mx-auto mt-8 h-64 w-full max-w-3xl rounded-2xl" />
        );
    if (error || !data)
        return (
            <p className="p-8 text-center text-sm text-muted-foreground">
                {t("notFound")}
            </p>
        );
    const { user, reviews } = data;
    const since = new Date(user.created_at).getFullYear();
    const prefs = (
        Object.entries(user.prefs ?? {}) as [keyof Pref, string][]
    ).filter(([key, value]) =>
        (PREF_OPTIONS[key] as readonly string[] | undefined)?.includes(value),
    );

    return (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
            <div className="flex items-center gap-5">
                <UserAvatar
                    name={user.name}
                    seed={user.avatar_seed}
                    src={user.avatar_url}
                    size="xl"
                />
                <div className="flex flex-col gap-1">
                    <h1 className="text-2xl font-semibold">{user.name}</h1>
                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Rating
                            value={user.rating}
                            count={user.reviews_count}
                        />
                        {user.age && `· ${t("age", { age: user.age })}`} ·{" "}
                        {t("since", { year: since })}
                    </span>
                    <span className="text-sm text-muted-foreground">
                        {t("stats", {
                            driver: user.trips_as_driver,
                            passenger: user.trips_as_passenger,
                        })}
                    </span>
                </div>
            </div>
            {user.bio && (
                <p className="rounded-2xl border border-border/60 bg-card/50 p-4 text-sm">
                    {user.bio}
                </p>
            )}
            {prefs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {prefs.map(([key, value]) => (
                        <Badge key={key} variant="secondary">
                            {f.pref(key, value as Pref[typeof key])}
                        </Badge>
                    ))}
                </div>
            )}
            <div className="flex flex-col gap-3">
                <h2 className="font-medium">{t("reviews")}</h2>
                {reviews.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        {t("noReviews")}
                    </p>
                )}
                {reviews.map((r) => (
                    <div
                        key={r.id}
                        className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-card/50 p-4"
                    >
                        <div className="flex items-center gap-2 text-sm">
                            <UserAvatar
                                name={r.author.name}
                                seed={r.author.avatar_seed}
                                src={r.author.avatar_url}
                                size="sm"
                            />
                            <span className="font-medium">{r.author.name}</span>
                            <span className="flex">
                                {[1, 2, 3, 4, 5].map((n) => (
                                    <Star
                                        key={n}
                                        className={cn(
                                            "size-3.5",
                                            n <= r.rating
                                                ? "fill-brand text-brand"
                                                : "text-muted-foreground/40",
                                        )}
                                    />
                                ))}
                            </span>
                            <span className="ml-auto text-xs text-muted-foreground">
                                {f.relativeDay(r.created_at)}
                            </span>
                        </div>
                        {r.text && <p className="text-sm">{r.text}</p>}
                        <span className="text-xs text-muted-foreground">
                            {t(
                                r.role === "driver"
                                    ? "asDriver"
                                    : "asPassenger",
                            )}{" "}
                            · {r.route}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}
