"use client";

import { CarFront, UserRound } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export type SearchRole = "passenger" | "driver";

export function searchRole(params: URLSearchParams): SearchRole {
    return params.get("role") === "driver" ? "driver" : "passenger";
}

const ROLES = [
    { value: "passenger", icon: UserRound },
    { value: "driver", icon: CarFront },
] as const;

/**
 * Кого ищем на этой странице: машину попутчику или попутчиков водителю. Роль
 * меняет смысл всех полей под собой, поэтому переключатель стоит первой строкой
 * внутри карточки фильтра, а не отдельной полоской над ней. Выбор уезжает в
 * адрес — ссылка открывает нужную сторону сразу.
 */
export function SearchRoleSwitch({ className }: { className?: string }) {
    const t = useTranslations("searchRole");
    const params = useSearchParams();
    const router = useRouter();
    const role = searchRole(new URLSearchParams(params.toString()));

    function change(next: SearchRole) {
        const p = new URLSearchParams(params.toString());
        if (next === "driver") p.set("role", "driver");
        else p.delete("role");
        router.push(`/search?${p.toString()}`);
    }

    return (
        <div className={cn("flex flex-col gap-1.5", className)}>
            <div
                role="tablist"
                aria-label={t("label")}
                className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1"
            >
                {ROLES.map(({ value, icon: Icon }) => (
                    <button
                        key={value}
                        type="button"
                        role="tab"
                        aria-selected={value === role}
                        onClick={() => change(value)}
                        className={cn(
                            "flex h-10 min-w-0 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors sm:px-3",
                            value === role
                                ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        <Icon
                            className={cn(
                                "size-4 shrink-0",
                                value === role && "text-brand",
                            )}
                        />
                        {/* Экран бывает 320px: там подпись короче, иначе
                            «Ищу попутчиков» обрывается многоточием. */}
                        <span className="truncate sm:hidden">
                            {t(`${value}Short`)}
                        </span>
                        <span className="hidden truncate sm:inline">
                            {t(value)}
                        </span>
                    </button>
                ))}
            </div>
            <p className="px-1 text-xs text-muted-foreground">
                {t(`${role}Hint`)}
            </p>
        </div>
    );
}
