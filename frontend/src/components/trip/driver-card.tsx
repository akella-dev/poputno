import { CarFront, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { Rating } from "@/components/rating";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { PREF_OPTIONS, useFormat, type Pref } from "@/lib/format";
import type { Trip } from "@/lib/types";

export function DriverCard({
    trip,
    chatHref,
}: {
    trip: Trip;
    chatHref?: string | null;
}) {
    const t = useTranslations("driverCard");
    const f = useFormat();
    // Только известные варианты: старые или чужие значения не показываем сырыми ключами.
    const prefs = (
        Object.entries(trip.driver.prefs ?? {}) as [keyof Pref, string][]
    ).filter(([key, value]) =>
        (PREF_OPTIONS[key] as readonly string[] | undefined)?.includes(value),
    );
    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-border/60 bg-card/50 p-5">
            <div className="flex items-center gap-3">
                <UserAvatar
                    name={trip.driver.name}
                    seed={trip.driver.avatar_seed}
                    src={trip.driver.avatar_url}
                    size="lg"
                />
                <div className="flex flex-col">
                    <Link
                        href={`/users/${trip.driver.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                    >
                        {trip.driver.name}
                    </Link>
                    <Rating
                        value={trip.driver.rating}
                        count={trip.driver.reviews_count}
                    />
                </div>
                {chatHref && (
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="ml-auto"
                    >
                        <Link href={chatHref}>
                            <MessageCircle data-icon="inline-start" />
                            {t("message")}
                        </Link>
                    </Button>
                )}
            </div>
            {prefs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {prefs.map(([key, value]) => (
                        <Badge key={key} variant="secondary">
                            {f.pref(key, value as Pref[typeof key])}
                        </Badge>
                    ))}
                </div>
            )}
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <CarFront className="size-4" />
                {trip.car.color} {trip.car.brand} {trip.car.model} ·{" "}
                {f.fuel(trip.car.fuel)}
            </div>
            {trip.comment && (
                <p className="rounded-xl bg-muted/40 p-3 text-sm">
                    {t("quote", { text: trip.comment })}
                </p>
            )}
        </div>
    );
}
