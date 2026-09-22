"use client";

import {
    ArrowRight,
    CarFront,
    Route as RouteIcon,
    UsersRound,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import type { DemandFlow } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Параметры направления для поиска и публикации. Радиус городской: заявка из
 * пригорода всё равно считается «по пути» — так же, как её считает сервер.
 */
export function flowQuery(flow: DemandFlow, date: string, seats = 3): string {
    const params = new URLSearchParams();
    for (const [key, place] of [
        ["from", flow.from],
        ["to", flow.to],
    ] as const) {
        params.set(key, `${place.point.lat},${place.point.lon}`);
        params.set(`${key}_label`, place.name);
        params.set(`${key}_radius`, "15000");
    }
    params.set("date", date);
    params.set("seats", String(seats));
    return params.toString();
}

/** Направление в списке: цифры, а при выборе — что с ними делать. */
export function FlowCard({
    flow,
    date,
    active,
    onSelect,
}: {
    flow: DemandFlow;
    date: string;
    active: boolean;
    onSelect: () => void;
}) {
    const t = useTranslations("demand");
    const f = useFormat();
    const ref = useRef<HTMLLIElement>(null);
    const deficit = flow.demand - flow.supply;
    const ratio = flow.supply / Math.max(1, flow.demand);
    const query = flowQuery(flow, date);

    // Выбор с карты должен быть виден и в списке.
    useEffect(() => {
        if (active) ref.current?.scrollIntoView({ block: "nearest" });
    }, [active]);

    return (
        <li
            ref={ref}
            className={cn(
                "flex flex-col rounded-xl border bg-card/50 transition-colors",
                active
                    ? "border-brand/60 ring-2 ring-brand/20"
                    : "border-border/60 hover:border-brand/30",
            )}
        >
            <button
                type="button"
                onClick={onSelect}
                aria-expanded={active}
                className="flex flex-col gap-1.5 p-3 text-left"
            >
                <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                        <span className="truncate">{flow.from.name}</span>
                        <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
                        <span className="truncate">{flow.to.name}</span>
                    </span>
                    {deficit > 0 && (
                        <Badge variant="destructive" className="shrink-0">
                            {t("missing", { seats: f.seats(deficit) })}
                        </Badge>
                    )}
                </span>
                <span className="text-xs text-muted-foreground">
                    {t("flow", {
                        demand: f.seats(flow.demand),
                        supply: f.seats(flow.supply),
                    })}
                </span>
                <span
                    className={cn(
                        "h-1.5 overflow-hidden rounded-full",
                        deficit > 0 ? "bg-destructive/15" : "bg-success/15",
                    )}
                >
                    <span
                        className={cn(
                            "block h-full rounded-full transition-all",
                            deficit > 0 ? "bg-destructive" : "bg-success",
                        )}
                        style={{ width: `${Math.min(100, ratio * 100)}%` }}
                    />
                </span>
            </button>
            <div className="flex flex-col gap-2 border-t border-border/60 px-3 py-2">
                {active && (
                    <div className="flex animate-in flex-wrap gap-2 duration-200 fade-in">
                        <Button asChild size="sm">
                            <Link href={`/search?role=driver&${query}`}>
                                <UsersRound data-icon="inline-start" />
                                {t("actionSearch")}
                            </Link>
                        </Button>
                        <Button asChild size="sm" variant="outline">
                            <Link href={`/offer?as=driver&${query}`}>
                                <CarFront data-icon="inline-start" />
                                {t("actionOffer")}
                            </Link>
                        </Button>
                    </div>
                )}
                {/* Ссылка на направление видна всегда: это и переход для
                    человека, и перелинковка для поисковика. */}
                <Link
                    href={`/routes/${flow.from.slug}/${flow.to.slug}`}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                    <RouteIcon className="size-3" />
                    {t("actionDirection", {
                        from: flow.from.name,
                        to: flow.to.name,
                    })}
                </Link>
            </div>
        </li>
    );
}
