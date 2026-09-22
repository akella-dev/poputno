// Форматирование для интерфейса. Весь сервис — в одном часовом поясе (ЦФО и СЗФО).

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import type { Fuel, StopKind } from "./types";

export const TZ = "Europe/Moscow";

const dateKeyFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

/** Дата в формате API (ГГГГ-ММ-ДД) по московскому времени. */
export const dateKey = (d: Date = new Date()): string => dateKeyFmt.format(d);

export function initials(name: string): string {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("");
}

/** Предпочтения в дороге и их варианты — в порядке показа. */
export const PREF_OPTIONS = {
    chat: ["quiet", "normal", "talkative"],
    music: ["no", "quiet", "yes"],
    smoking: ["no", "yes"],
    pets: ["no", "yes"],
} as const;

export type Pref = {
    [K in keyof typeof PREF_OPTIONS]: (typeof PREF_OPTIONS)[K][number];
};

// Английский — в британском варианте: 24-часовое время и «20 September», как
// привычно по эту сторону Атлантики и не путает с русской версией.
const INTL_LOCALE: Record<string, string> = { ru: "ru-RU", en: "en-GB" };

/**
 * Форматтеры текущего языка. Хук, а не функции модуля: язык приходит из
 * next-intl, а один процесс Next рендерит страницы на разных языках.
 */
export function useFormat() {
    const locale = useLocale();
    const t = useTranslations("format");
    const l = useTranslations("labels");

    return useMemo(() => {
        const tag = INTL_LOCALE[locale] ?? locale;
        const timeFmt = new Intl.DateTimeFormat(tag, {
            timeZone: TZ,
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
        });
        const dayFmt = new Intl.DateTimeFormat(tag, {
            timeZone: TZ,
            day: "numeric",
            month: "long",
        });
        const weekdayFmt = new Intl.DateTimeFormat(tag, {
            timeZone: TZ,
            weekday: "short",
            day: "numeric",
            month: "long",
        });
        const numberFmt = new Intl.NumberFormat(tag, {
            maximumFractionDigits: 0,
        });
        // Журнал читают по секундам: «21.09, 15:36:35».
        const stampFmt = new Intl.DateTimeFormat(tag, {
            timeZone: TZ,
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23",
        });
        const agoFmt = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
        const kmFmt = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 });
        const rubFmt = new Intl.NumberFormat(tag, {
            style: "currency",
            currency: "RUB",
            currencyDisplay: "narrowSymbol",
            maximumFractionDigits: 0,
        });

        const time = (iso: string | Date): string =>
            timeFmt.format(new Date(iso));
        const day = (iso: string | Date): string =>
            dayFmt.format(new Date(iso));
        const weekday = (iso: string | Date): string =>
            weekdayFmt.format(new Date(iso));

        return {
            time,
            day,
            weekday,
            /** «сегодня», «завтра» или «пт, 26 сентября». */
            relativeDay(iso: string | Date): string {
                const key = dateKey(new Date(iso));
                if (key === dateKey()) return t("today");
                if (key === dateKey(new Date(Date.now() + 86_400_000)))
                    return t("tomorrow");
                return weekday(iso);
            },
            seats: (n: number): string => t("seats", { count: n }),
            duration(seconds: number): string {
                const total = Math.max(0, Math.round(seconds / 60));
                const h = Math.floor(total / 60);
                const m = total % 60;
                if (h === 0) return t("minutes", { m });
                return m === 0
                    ? t("hours", { h })
                    : t("hoursMinutes", { h, m });
            },
            minutes: (seconds: number): string =>
                t("minutes", { m: Math.max(0, Math.round(seconds / 60)) }),
            distance(meters: number): string {
                if (meters < 1000)
                    return t("meters", { value: Math.round(meters / 10) * 10 });
                const km = meters / 1000;
                return t("kilometers", {
                    value:
                        km < 10
                            ? kmFmt.format(km)
                            : numberFmt.format(Math.round(km)),
                });
            },
            price: (value: number): string => rubFmt.format(value),
            /** Размер файла: КБ до мегабайта, дальше МБ с десятыми. */
            bytes(value: number): string {
                const kb = value / 1024;
                return kb < 1024
                    ? t("kilobytes", { value: Math.max(1, Math.round(kb)) })
                    : t("megabytes", { value: kmFmt.format(kb / 1024) });
            },
            number: (value: number): string => numberFmt.format(value),
            /** Точное время события — для журнала и аудита. */
            stamp: (iso: string | Date): string =>
                stampFmt.format(new Date(iso)),
            /** «5 минут назад»: у свежих записей это читается быстрее даты. */
            ago(iso: string | Date): string {
                const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
                const steps: [number, Intl.RelativeTimeFormatUnit][] = [
                    [60, "second"],
                    [3600, "minute"],
                    [86_400, "hour"],
                    [2_592_000, "day"],
                    [31_536_000, "month"],
                ];
                for (const [limit, unit] of steps) {
                    if (Math.abs(seconds) < limit) {
                        const divisor = limit === 60 ? 1 : limit / 60;
                        return agoFmt.format(
                            Math.round(seconds / divisor),
                            unit,
                        );
                    }
                }
                return agoFmt.format(Math.round(seconds / 31_536_000), "year");
            },
            fuel: (kind: Fuel): string => l(`fuel.${kind}`),
            stop: (kind: StopKind): string => l(`stop.${kind}`),
            // TS не связывает группу и её варианты в шаблонной строке — ключ проверен типом Pref.
            pref: <K extends keyof Pref>(group: K, value: Pref[K]): string =>
                l(`pref.${group}.${value}` as Parameters<typeof l>[0]),
        };
    }, [locale, t, l]);
}

export type Format = ReturnType<typeof useFormat>;
