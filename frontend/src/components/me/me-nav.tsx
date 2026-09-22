"use client";

import { useTranslations } from "next-intl";

import { Rating } from "@/components/rating";
import { UserAvatar } from "@/components/user-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, usePathname } from "@/i18n/navigation";
import { useRequireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const TABS = [
    { href: "/me/trips", key: "driver" },
    { href: "/me/bookings", key: "passenger" },
    { href: "/me/requests", key: "requests" },
    { href: "/me/cars", key: "cars" },
    { href: "/me/profile", key: "profile" },
] as const;

export function MeNav() {
    const t = useTranslations("meNav");
    const me = useRequireMe();
    const pathname = usePathname();
    return (
        <div className="flex flex-col gap-5">
            {me ? (
                <div className="flex items-center gap-4">
                    <UserAvatar
                        name={me.name}
                        seed={me.avatar_seed}
                        src={me.avatar_url}
                        size="lg"
                    />
                    <div className="flex flex-col gap-0.5">
                        <span className="text-xl font-semibold">{me.name}</span>
                        <span className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Rating
                                value={me.rating}
                                count={me.reviews_count}
                            />
                            ·{" "}
                            {t("stats", {
                                driver: me.trips_as_driver,
                                passenger: me.trips_as_passenger,
                            })}
                        </span>
                    </div>
                </div>
            ) : (
                <Skeleton className="h-12 w-72" />
            )}
            <nav className="flex gap-1 overflow-x-auto border-b border-border/60">
                {TABS.map((tab) => (
                    <Link
                        key={tab.href}
                        href={tab.href}
                        className={cn(
                            "-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
                            pathname === tab.href
                                ? "border-brand text-foreground"
                                : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {t(tab.key)}
                    </Link>
                ))}
            </nav>
        </div>
    );
}
