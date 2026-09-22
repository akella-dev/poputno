"use client";

import { Minus, Plus, UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { useFormat } from "@/lib/format";
import { cn } from "@/lib/utils";

export function SeatsInput({
    value,
    onChange,
    max = 4,
    className,
}: {
    value: number;
    onChange: (v: number) => void;
    max?: number;
    className?: string;
}) {
    const t = useTranslations("place");
    const f = useFormat();
    return (
        <div
            className={cn(
                "flex h-12 items-center gap-2 rounded-xl border border-input bg-input/30 px-3 text-sm",
                className,
            )}
        >
            <UsersRound className="size-4 text-muted-foreground" />
            <span className="flex-1 whitespace-nowrap">{f.seats(value)}</span>
            <button
                type="button"
                aria-label={t("fewer")}
                disabled={value <= 1}
                onClick={() => onChange(value - 1)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
            >
                <Minus className="size-3.5" />
            </button>
            <button
                type="button"
                aria-label={t("more")}
                disabled={value >= max}
                onClick={() => onChange(value + 1)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
            >
                <Plus className="size-3.5" />
            </button>
        </div>
    );
}
