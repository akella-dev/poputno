"use client";

import { enGB, ru } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Calendar } from "@/components/ui/calendar";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { dateKey, useFormat } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Дата в формате API «ГГГГ-ММ-ДД» (по Москве). Прошлые дни недоступны. */
export function DateInput({
    value,
    onChange,
    className,
    maxDays = 60,
}: {
    value: string;
    onChange: (v: string) => void;
    className?: string;
    maxDays?: number;
}) {
    const t = useTranslations("place");
    const f = useFormat();
    const locale = useLocale();
    const [open, setOpen] = useState(false);
    const selected = value ? new Date(`${value}T12:00:00`) : undefined;
    const today = new Date(`${dateKey()}T00:00:00`);
    const last = new Date(today.getTime() + maxDays * 86_400_000);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    className={cn(
                        "flex h-12 items-center gap-2.5 rounded-xl border border-input bg-input/30 px-3 text-left text-sm transition-colors outline-none hover:bg-input/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30",
                        className,
                    )}
                >
                    <CalendarDays className="size-4 text-muted-foreground" />
                    <span className="first-letter:uppercase">
                        {value
                            ? f.relativeDay(`${value}T12:00:00+03:00`)
                            : t("when")}
                    </span>
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-0">
                <Calendar
                    mode="single"
                    locale={locale === "ru" ? ru : enGB}
                    weekStartsOn={1}
                    selected={selected}
                    disabled={{ before: today, after: last }}
                    onSelect={(d) => {
                        if (d) {
                            onChange(
                                dateKey(
                                    new Date(
                                        d.getFullYear(),
                                        d.getMonth(),
                                        d.getDate(),
                                        12,
                                    ),
                                ),
                            );
                            setOpen(false);
                        }
                    }}
                />
            </PopoverContent>
        </Popover>
    );
}
