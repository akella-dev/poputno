"use client";

import { useTranslations } from "next-intl";

import { useFormat } from "@/lib/format";
import type { DepartureOption } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Цвет точки: спокойно, внимательнее, опасно — по всему пути, не в точке. */
const TONE = ["bg-success", "bg-warning", "bg-destructive"] as const;

/**
 * Время выезда лентой: погода считается для каждого получаса вокруг выбранного
 * часа и сразу на всём маршруте. Плитки те же, что у погоды выше, — это одна
 * карточка, только верхняя лента отвечает «что в пути», а эта — «когда выехать».
 */
export function DepartureStrip({
    options,
    best,
    value,
    onPick,
}: {
    options: DepartureOption[];
    best?: DepartureOption | null;
    /** Выбранное время «ЧЧ:ММ»: им подсвечивается своя отметка. */
    value: string;
    onPick: (iso: string) => void;
}) {
    const t = useTranslations("offer");
    const f = useFormat();
    if (options.length === 0) return null;

    return (
        <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
            <span className="text-sm font-medium">{t("departures")}</span>
            <div className="-mx-1 flex gap-1 overflow-x-auto pb-1">
                {options.map((o) => {
                    const time = f.time(o.departure_at);
                    return (
                        <button
                            key={o.departure_at}
                            type="button"
                            onClick={() => onPick(o.departure_at)}
                            aria-pressed={time === value}
                            className={cn(
                                "flex min-w-14 flex-col items-center gap-1 rounded-lg px-1.5 py-2 text-xs transition-colors",
                                // Фон у всех одинаковый: риск несёт точка, а
                                // ряд красных плиток пугал бы сильнее, чем есть.
                                time === value
                                    ? "bg-brand/10 text-brand ring-1 ring-brand/30"
                                    : "bg-muted/40 hover:bg-muted",
                            )}
                        >
                            <span className="font-medium tabular-nums">
                                {time}
                            </span>
                            <span
                                className={cn(
                                    "size-1.5 rounded-full",
                                    TONE[o.level] ?? TONE[0],
                                )}
                            />
                        </button>
                    );
                })}
            </div>
            <p className="text-xs text-muted-foreground">
                {best && best.shift_s !== 0
                    ? t("departuresBest", { time: f.time(best.departure_at) })
                    : t("departuresHint")}
            </p>
        </div>
    );
}
