"use client";

import { ArrowDownUp, CircleDot, Flag, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DateInput } from "@/components/date-input";
import { PlaceInput } from "@/components/place-input";
import { SeatsInput } from "@/components/seats-input";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { dateKey } from "@/lib/format";
import { toSearchParams, type SearchQuery } from "@/lib/search-params";
import type { Place } from "@/lib/types";
import { cn } from "@/lib/utils";

import type { ReactNode } from "react";

/** `hero` — в одну строку на главной, `sidebar` — компактно в колонке выдачи. */
export function SearchForm({
    initial,
    className,
    variant = "hero",
    role,
    roleSwitch,
}: {
    initial?: Partial<SearchQuery>;
    className?: string;
    variant?: "hero" | "sidebar";
    /** `driver` — искать не поездки, а попутчиков по своему маршруту. */
    role?: "driver";
    /** Переключатель роли: он часть карточки фильтра, а не строка над ней. */
    roleSwitch?: ReactNode;
}) {
    const t = useTranslations("searchForm");
    const sidebar = variant === "sidebar";
    const router = useRouter();
    const [from, setFrom] = useState<Place | null>(initial?.from ?? null);
    const [to, setTo] = useState<Place | null>(initial?.to ?? null);
    const [date, setDate] = useState(initial?.date ?? dateKey());
    const [seats, setSeats] = useState(initial?.seats ?? 1);
    const [touched, setTouched] = useState(false);

    function submit(e: React.FormEvent) {
        e.preventDefault();
        setTouched(true);
        if (!from || !to) return;
        const params = toSearchParams({ from, to, date, seats });
        if (role) params.set("role", role);
        router.push(`/search?${params.toString()}`);
    }

    return (
        <div
            className={cn(
                "flex flex-col gap-2 rounded-2xl border p-2",
                sidebar
                    ? "border-border/60 bg-card/50"
                    : "border-border/70 bg-card/80 shadow-2xl shadow-black/10 backdrop-blur-xl dark:shadow-black/30",
                className,
            )}
        >
            {roleSwitch}
            <form
                onSubmit={submit}
                className={cn(
                    "grid gap-2",
                    sidebar
                        ? "grid-cols-2"
                        : "md:grid-cols-[1fr_auto_1fr] lg:grid-cols-[1fr_auto_1fr_11rem_10rem_auto]",
                )}
            >
                <PlaceInput
                    value={from}
                    onChange={setFrom}
                    placeholder={t("from")}
                    icon={<CircleDot />}
                    invalid={touched && !from}
                    className={cn(sidebar && "col-span-2")}
                />
                {!sidebar && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="self-center justify-self-center text-muted-foreground md:rotate-90"
                        aria-label={t("swap")}
                        onClick={() => {
                            setFrom(to);
                            setTo(from);
                        }}
                    >
                        <ArrowDownUp />
                    </Button>
                )}
                <PlaceInput
                    value={to}
                    onChange={setTo}
                    placeholder={t("to")}
                    icon={<Flag />}
                    near={from?.point}
                    invalid={touched && !to}
                    className={cn(sidebar && "col-span-2")}
                />
                <DateInput
                    value={date}
                    onChange={setDate}
                    className={cn(sidebar && "h-10")}
                />
                <SeatsInput
                    value={seats}
                    onChange={setSeats}
                    className={cn(sidebar && "h-10")}
                />
                <Button
                    type="submit"
                    size="lg"
                    className={cn(
                        sidebar
                            ? "col-span-2"
                            : "h-12 px-6 md:col-span-3 lg:col-span-1",
                    )}
                >
                    <Search data-icon="inline-start" />
                    {t("submit")}
                </Button>
            </form>
        </div>
    );
}
