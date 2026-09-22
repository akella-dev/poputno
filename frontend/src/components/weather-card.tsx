"use client";

import {
    CloudFog,
    CloudLightning,
    CloudRain,
    CloudSnow,
    Snowflake,
    Sun,
    ThermometerSnowflake,
    Wind,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useFormat } from "@/lib/format";
import type { Weather, WeatherPoint } from "@/lib/types";
import { cn } from "@/lib/utils";

const RISK_ICON = {
    ice: ThermometerSnowflake,
    snow: CloudSnow,
    rain: CloudRain,
    wind: Wind,
    fog: CloudFog,
    storm: CloudLightning,
};

function icon(p: WeatherPoint) {
    if (p.risks[0]) return RISK_ICON[p.risks[0].type];
    if ((p.snowfall ?? 0) > 0) return Snowflake;
    if ((p.precipitation ?? 0) > 0.2) return CloudRain;
    return Sun;
}

/**
 * Погода по маршруту: сводка рисков и лента точек «время проезда — что там».
 * Карточка одна и для опубликованной поездки, и для той, что водитель ещё
 * набирает: данные приходят одинаковые (`/trips/{id}/weather` и
 * `/weather/preview`), а значит и показывать их дважды по-разному незачем.
 * В `footer` страница добавляет своё — на публикации это выбор времени выезда.
 */
export function WeatherCard({
    data,
    loading,
    footer,
}: {
    data?: Weather;
    loading?: boolean;
    footer?: ReactNode;
}) {
    const t = useTranslations("weather");
    const f = useFormat();

    return (
        <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card/50 p-5">
            <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{t("title")}</span>
                <span className="text-xs text-muted-foreground">
                    {t("subtitle")}
                </span>
            </div>
            {loading && <Skeleton className="h-24" />}
            {data && !data.available && (
                <p className="text-sm text-muted-foreground">{data.reason}</p>
            )}
            {data?.available && (
                <>
                    {data.level > 0 ? (
                        <Alert
                            variant={
                                data.level === 2 ? "destructive" : "default"
                            }
                            className={cn(
                                data.level === 1 && "border-brand-3/40",
                            )}
                        >
                            <ThermometerSnowflake />
                            <AlertTitle>
                                {data.level === 2 ? t("danger") : t("caution")}
                            </AlertTitle>
                            <AlertDescription>
                                {data.summary.join(" · ")}
                            </AlertDescription>
                        </Alert>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {t("clear")}
                        </p>
                    )}
                    <div className="-mx-1 flex gap-1 overflow-x-auto pb-1">
                        {data.points.map((p) => {
                            const Icon = icon(p);
                            const level = Math.max(
                                0,
                                ...p.risks.map((r) => r.level),
                            );
                            return (
                                <div
                                    key={p.offset_s}
                                    title={p.risks
                                        .map((r) => r.text)
                                        .join(", ")}
                                    className={cn(
                                        "flex min-w-14 flex-col items-center gap-1 rounded-lg px-1.5 py-2 text-xs",
                                        level === 2
                                            ? "bg-destructive/15 text-destructive"
                                            : level === 1
                                              ? "bg-brand-3/15"
                                              : "bg-muted/40",
                                    )}
                                >
                                    <span className="text-muted-foreground tabular-nums">
                                        {f.time(p.at)}
                                    </span>
                                    <Icon className="size-4" />
                                    <span className="font-medium tabular-nums">
                                        {Math.round(p.temperature)}°
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
            {footer}
        </div>
    );
}
