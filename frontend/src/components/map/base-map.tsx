"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { StyleSpecification } from "maplibre-gl";
import { useLocale, useTranslations } from "next-intl";
import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type ReactNode,
    type Ref,
} from "react";
import MapGL, {
    NavigationControl,
    type MapLayerMouseEvent,
    type MapRef,
    type ViewState,
} from "react-map-gl/maplibre";

import { Skeleton } from "@/components/ui/skeleton";
import type { Bounds } from "@/lib/geo";
import { cn } from "@/lib/utils";
import { useMapTheme } from "./colors";
import { loadMapStyle } from "./style";

/** Центр региона сервиса: между Москвой и Петербургом. */
export const REGION_VIEW: Partial<ViewState> = {
    longitude: 34.8,
    latitude: 57.6,
    zoom: 5,
};

type Props = {
    className?: string;
    children?: ReactNode;
    initialView?: Partial<ViewState>;
    interactive?: boolean;
    controls?: boolean;
    onClick?: (e: MapLayerMouseEvent) => void;
    interactiveLayerIds?: string[];
    onMouseMove?: (e: MapLayerMouseEvent) => void;
    onMouseLeave?: (e: MapLayerMouseEvent) => void;
    cursor?: string;
    ref?: Ref<MapRef>;
    /** Вписать эти границы: при загрузке карты и при каждом их изменении. */
    fit?: Bounds | null;
    fitPadding?:
        number | { top: number; bottom: number; left: number; right: number };
    fitMaxZoom?: number;
};

export function BaseMap({
    className,
    children,
    initialView,
    interactive = true,
    controls = true,
    ref,
    fit,
    fitPadding = 70,
    fitMaxZoom = 13,
    ...handlers
}: Props) {
    const t = useTranslations("map");
    const theme = useMapTheme();
    const locale = useLocale();
    // Стиль прежней темы остаётся на экране, пока грузится новый: карта не
    // пересоздаётся, а слои поверх (Source/Layer) react-map-gl добавит заново.
    const [style, setStyle] = useState<StyleSpecification | null>(null);
    const [failed, setFailed] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const own = useRef<MapRef | null>(null);
    // Пользователь двигал карту сам — больше не вписываем за него при ресайзе.
    const touched = useRef(false);

    // Свой ref нужен для вписывания, внешний — вызывающему; отдаём оба.
    const setRef = useCallback(
        (map: MapRef | null) => {
            own.current = map;
            if (typeof ref === "function") ref(map);
            else if (ref) (ref as { current: MapRef | null }).current = map;
        },
        [ref],
    );

    const fitKey = fit
        ? fit
              .flat()
              .map((n) => n.toFixed(4))
              .join(",")
        : "";
    useEffect(() => {
        if (loaded && fit)
            own.current?.fitBounds(fit, {
                padding: fitPadding,
                duration: 500,
                maxZoom: fitMaxZoom,
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- границы сравниваем по значению
    }, [loaded, fitKey]);

    // Контейнер часто получает итоговый размер уже после загрузки карты (сетка,
    // шрифты) — тогда вписанные границы «съезжают». Перевписываем при ресайзе.
    const refit = () => {
        if (fit && !touched.current)
            own.current?.fitBounds(fit, {
                padding: fitPadding,
                duration: 0,
                maxZoom: fitMaxZoom,
            });
    };

    useEffect(() => {
        let alive = true;
        loadMapStyle(theme, locale)
            .then((s) => alive && setStyle(s))
            .catch(() => alive && setFailed(true));
        return () => {
            alive = false;
        };
    }, [theme, locale]);

    return (
        <div
            className={cn("relative overflow-hidden bg-background", className)}
        >
            {style ? (
                <MapGL
                    ref={setRef}
                    initialViewState={initialView ?? REGION_VIEW}
                    mapStyle={style}
                    interactive={interactive}
                    attributionControl={{ compact: true }}
                    style={{ width: "100%", height: "100%" }}
                    onResize={refit}
                    onDragStart={() => (touched.current = true)}
                    onZoomStart={(e) => {
                        if (e.originalEvent) touched.current = true;
                    }}
                    onLoad={(e) => {
                        setLoaded(true);
                        // Отладка в dev: карты доступны из консоли как window.__maps.
                        if (process.env.NODE_ENV !== "production") {
                            const w = window as unknown as {
                                __maps?: unknown[];
                            };
                            (w.__maps ??= []).push(e.target);
                        }
                    }}
                    {...handlers}
                >
                    {controls && interactive && (
                        <NavigationControl
                            position="bottom-right"
                            showCompass={false}
                        />
                    )}
                    {children}
                </MapGL>
            ) : failed ? (
                <div className="flex size-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
                    {t("failed")}
                </div>
            ) : (
                <Skeleton className="size-full rounded-none" />
            )}
        </div>
    );
}
