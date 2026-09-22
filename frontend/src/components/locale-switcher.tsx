"use client";

import { Check, Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getPathname, usePathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/** Название языка — на нём самом: человек ищет «English», а не «Английский». */
export const LOCALE_NAME: Record<Locale, string> = {
    ru: "Русский",
    en: "English",
};

/**
 * Смена языка — полной загрузкой страницы, а не клиентским роутером: данные
 * из API (ошибки, подписи точек, погода) уже лежат в кэше на старом языке.
 *
 * Cookie ставим сами: адрес русской версии без префикса, и proxy по старой
 * cookie `NEXT_LOCALE=en` вернул бы человека обратно на /en.
 */
export function useSwitchLocale() {
    const pathname = usePathname();
    const active = useLocale();

    function choose(next: Locale) {
        if (next === active) return;
        document.cookie = `NEXT_LOCALE=${next}; path=/; max-age=31536000; samesite=lax`;
        const target = getPathname({ href: pathname, locale: next });
        window.location.assign(
            target + window.location.search + window.location.hash,
        );
    }

    return { active, choose };
}

/** Кнопка «RU/EN» со списком языков — для широкой шапки. */
export function LocaleSwitcher({ className }: { className?: string }) {
    const t = useTranslations("header");
    const { active, choose } = useSwitchLocale();

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    className={cn("gap-1.5 text-muted-foreground", className)}
                    aria-label={t("language")}
                >
                    <Languages />
                    <span className="font-mono text-xs tracking-wider uppercase">
                        {active}
                    </span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
                {routing.locales.map((locale) => (
                    <DropdownMenuItem
                        key={locale}
                        onSelect={() => choose(locale)}
                    >
                        {LOCALE_NAME[locale]}
                        {locale === active && (
                            <Check className="ml-auto text-brand" />
                        )}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
