"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { Layer, Source, type MapRef } from "react-map-gl/maplibre";
import type { GeoJSONSource } from "maplibre-gl";
import { useTranslations } from "next-intl";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { ServiceArea } from "@/components/map/service-area";
import { api } from "@/lib/api";
import { along, decode, type LngLat } from "@/lib/geo";
import type { Overview } from "@/lib/types";

/**
 * Карта в шапке: все ближайшие поездки сети и «машины», бегущие по маршрутам.
 * Анимация — обновлением одного GeoJSON-источника, без React-ререндеров.
 */
export function HeroMap() {
    const mapColor = useMapColor();
    const ref = useRef<MapRef>(null);
    const { data } = useQuery({
        queryKey: ["overview"],
        queryFn: () => api<Overview>("/overview"),
        staleTime: 60_000,
    });

    const lines = useMemo(
        () =>
            (data?.trips ?? [])
                .map((t) => decode(t.polyline))
                .filter((l) => l.length > 1),
        [data],
    );

    const routes = useMemo<GeoJSON.FeatureCollection>(
        () => ({
            type: "FeatureCollection",
            features: lines.map((coordinates, i) => ({
                type: "Feature",
                properties: { i },
                geometry: { type: "LineString", coordinates },
            })),
        }),
        [lines],
    );

    useEffect(() => {
        if (lines.length === 0) return;
        // У каждой машины свой сдвиг и скорость — поток выглядит живым.
        const offsets = lines.map((_, i) => (i * 0.137) % 1);
        const speeds = lines.map((_, i) => 0.012 + ((i * 7) % 10) / 1000);
        let frame = 0;
        let last = 0;
        const tick = (now: number) => {
            frame = requestAnimationFrame(tick);
            if (now - last < 40) return;
            last = now;
            const source = ref.current?.getMap().getSource("hero-cars") as
                GeoJSONSource | undefined;
            if (!source) return;
            const t = now / 1000;
            const features = lines.map((line, i) => {
                const f = (offsets[i] + t * speeds[i]) % 1;
                const p: LngLat = along(line, f);
                return {
                    type: "Feature" as const,
                    properties: {},
                    geometry: { type: "Point" as const, coordinates: p },
                };
            });
            source.setData({ type: "FeatureCollection", features });
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [lines]);

    return (
        <BaseMap
            ref={ref}
            className="absolute inset-0"
            interactive={false}
            controls={false}
            initialView={{ longitude: 33.6, latitude: 57.2, zoom: 5.2 }}
        >
            {/* Первым слоем — рабочий регион: сеть поездок ложится внутрь
                границы, а не висит над пустой картой мира. */}
            <ServiceArea dim={0.35} />
            <Source id="hero-routes" type="geojson" data={routes}>
                <Layer
                    id="hero-routes-line"
                    type="line"
                    layout={{ "line-join": "round", "line-cap": "round" }}
                    paint={{
                        "line-color": mapColor.brand(),
                        "line-width": 1.5,
                        "line-opacity": 0.5,
                    }}
                />
            </Source>
            <Source
                id="hero-cars"
                type="geojson"
                data={{ type: "FeatureCollection", features: [] }}
            >
                <Layer
                    id="hero-cars-glow"
                    type="circle"
                    paint={{
                        "circle-radius": 7,
                        "circle-color": mapColor.brand2(),
                        "circle-opacity": 0.18,
                        "circle-blur": 0.8,
                    }}
                />
                <Layer
                    id="hero-cars-dot"
                    type="circle"
                    paint={{
                        "circle-radius": 2.4,
                        "circle-color": mapColor.brand2(),
                    }}
                />
            </Source>
        </BaseMap>
    );
}

export function HeroStats() {
    const t = useTranslations("home.stats");
    const { data } = useQuery({
        queryKey: ["overview"],
        queryFn: () => api<Overview>("/overview"),
        staleTime: 60_000,
    });
    const items = [
        { key: "trips", value: data?.stats.trips },
        { key: "seats", value: data?.stats.seats },
        { key: "cities", value: data?.stats.cities },
        { key: "requests", value: data?.stats.requests },
    ] as const;
    return (
        <div className="flex flex-wrap gap-2">
            {items.map((item) => (
                <div
                    key={item.key}
                    className="flex items-baseline gap-1.5 rounded-full border border-border/60 bg-background/60 px-3 py-1.5 text-xs backdrop-blur"
                >
                    <span className="text-sm font-semibold tabular-nums">
                        {item.value ?? "—"}
                    </span>
                    <span className="text-muted-foreground">
                        {t(item.key, { count: item.value ?? 0 })}
                    </span>
                </div>
            ))}
        </div>
    );
}
