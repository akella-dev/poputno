"use client";

import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";

import { decode, lineFeature, type LngLat } from "@/lib/geo";
import { useMapColor } from "./colors";

type LineProps = {
    id: string;
    polyline?: string;
    coordinates?: LngLat[];
    color: string;
    width?: number;
    opacity?: number;
    dashed?: boolean;
    /** Подложка-обводка: линия читается поверх любой подложки. */
    casing?: boolean;
    beforeId?: string;
};

/** Линия маршрута из полилинии API или готовых координат. */
export function RouteLine({
    id,
    polyline,
    coordinates,
    color,
    width = 4,
    opacity = 1,
    dashed,
    casing = true,
    beforeId,
}: LineProps) {
    const mapColor = useMapColor();
    const data = useMemo(
        () => lineFeature(coordinates ?? (polyline ? decode(polyline) : [])),
        [coordinates, polyline],
    );

    return (
        <Source id={id} type="geojson" data={data} lineMetrics>
            {casing && !dashed && (
                <Layer
                    id={`${id}-casing`}
                    type="line"
                    beforeId={beforeId}
                    layout={{ "line-join": "round", "line-cap": "round" }}
                    paint={{
                        "line-color": mapColor.casing(),
                        "line-width": width + 3,
                        "line-opacity": opacity,
                    }}
                />
            )}
            <Layer
                id={`${id}-line`}
                type="line"
                beforeId={beforeId}
                layout={{ "line-join": "round", "line-cap": "round" }}
                paint={{
                    "line-color": color,
                    "line-width": width,
                    "line-opacity": opacity,
                    ...(dashed ? { "line-dasharray": [1.2, 1.6] } : {}),
                }}
            />
        </Source>
    );
}
