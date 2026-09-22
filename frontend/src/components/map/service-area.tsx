"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";

import { api } from "@/lib/api";
import type { ServiceArea as Area } from "@/lib/types";
import { useMapColor } from "./colors";

/** Контур рабочего региона: один на все карты и меняется только при импорте OSM. */
export function useServiceArea() {
    return useQuery({
        queryKey: ["geo-area"],
        queryFn: () => api<Area>("/geo/area"),
        staleTime: Infinity,
        gcTime: Infinity,
    });
}

/**
 * Где сервис работает. Всё за границей притеняется, сама граница обводится
 * пунктиром: видно, что мы возим по ЦФО и СЗФО, и понятно, почему точка за
 * их пределами не находится. Слой кладётся первым — поверх него рисуются
 * маршруты и метки.
 */
export function ServiceArea({
    dim = 0.5,
    tint = 0,
}: {
    dim?: number;
    /** Лёгкая заливка внутри: на обзорном масштабе регион «подсвечивается». */
    tint?: number;
}) {
    const mapColor = useMapColor();
    const { data } = useServiceArea();
    const geometry = data?.geometry ?? null;

    // Маска — прямоугольник во весь мир с дырами по форме региона: снаружи
    // подложка приглушена, внутри видна как есть.
    const mask = useMemo<GeoJSON.FeatureCollection | null>(() => {
        if (!geometry) return null;
        return {
            type: "FeatureCollection",
            features: [
                {
                    type: "Feature",
                    properties: {},
                    geometry: {
                        type: "Polygon",
                        coordinates: [
                            [
                                [-180, -85],
                                [180, -85],
                                [180, 85],
                                [-180, 85],
                                [-180, -85],
                            ],
                            ...geometry.coordinates.map(
                                (polygon) => polygon[0],
                            ),
                        ],
                    },
                },
            ],
        };
    }, [geometry]);

    const outline = useMemo<GeoJSON.FeatureCollection | null>(
        () =>
            geometry
                ? {
                      type: "FeatureCollection",
                      features: [{ type: "Feature", properties: {}, geometry }],
                  }
                : null,
        [geometry],
    );

    if (!mask || !outline) return null;

    return (
        <>
            <Source id="service-area-mask" type="geojson" data={mask}>
                <Layer
                    id="service-area-dim"
                    type="fill"
                    paint={{ "fill-color": mapColor.background(dim) }}
                />
            </Source>
            <Source id="service-area" type="geojson" data={outline}>
                {tint > 0 && (
                    <Layer
                        id="service-area-tint"
                        type="fill"
                        paint={{ "fill-color": mapColor.brand(tint) }}
                    />
                )}
                <Layer
                    id="service-area-line"
                    type="line"
                    paint={{
                        "line-color": mapColor.brand(0.55),
                        "line-width": 1.5,
                        "line-dasharray": [4, 2],
                    }}
                />
            </Source>
        </>
    );
}
