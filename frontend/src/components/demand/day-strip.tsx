"use client";

import { useTranslations } from "next-intl";

import { useFormat } from "@/lib/format";
import { cn } from "@/lib/utils";

const DAY_MS = 86_400_000;
const shift = (date: string, days: number) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
        .toISOString()
        .slice(0, 10);

/**
 * Спрос по дням: где столбик выше, там ждут больше. Отвечает на вопрос «когда
 * ехать» — его карта сама по себе не решает, а водителю он важнее географии.
 */
export function DayStrip({
    days,
    date,
    span,
    onPick,
}: {
    days: { date: string; seats: number }[];
    date: string;
    /** Сколько дней охватывает выбранный период — они подсвечены. */
    span: number;
    onPick: (date: string) => void;
}) {
    const t = useTranslations("demand");
    const f = useFormat();
    const max = Math.max(1, ...days.map((d) => d.seats));
    const end = shift(date, span);

    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
                {t("daysTitle")}
            </span>
            <div className="flex items-end gap-1">
                {days.map((day) => {
                    const inRange = day.date >= date && day.date < end;
                    return (
                        <button
                            key={day.date}
                            type="button"
                            onClick={() => onPick(day.date)}
                            aria-pressed={inRange}
                            title={`${f.weekday(`${day.date}T12:00:00`)} — ${t("requestsSeats", { seats: f.seats(day.seats) })}`}
                            className="group flex min-w-0 flex-1 flex-col items-center gap-1"
                        >
                            <span className="flex h-10 w-full items-end">
                                <span
                                    className={cn(
                                        "w-full rounded-t-sm transition-all",
                                        inRange
                                            ? "bg-brand"
                                            : "bg-muted-foreground/25 group-hover:bg-muted-foreground/40",
                                    )}
                                    style={{
                                        height: `${Math.max(8, (day.seats / max) * 100)}%`,
                                    }}
                                />
                            </span>
                            <span
                                className={cn(
                                    "text-[10px] tabular-nums",
                                    inRange
                                        ? "font-medium text-foreground"
                                        : "text-muted-foreground",
                                )}
                            >
                                {Number(day.date.slice(8))}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
