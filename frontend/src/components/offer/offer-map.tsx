"use client";

import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { RouteLine } from "@/components/map/layers";
import { PinMarker } from "@/components/map/markers";
import { ServiceArea } from "@/components/map/service-area";
import { bounds, lngLat, type LngLat } from "@/lib/geo";
import type { Place } from "@/lib/types";

/**
 * Карта страницы «Предложить» — одна на обе роли: и водитель, и попутчик
 * видят свой путь одинаково. Водителю добавляются запасные варианты маршрута
 * и точки непогоды, попутчику показывается один путь — больше данных у него
 * пока и нет.
 */
export function OfferMap({
    from,
    to,
    lines,
    active = 0,
    risky,
}: {
    from: Place | null;
    to: Place | null;
    /** Варианты маршрута; первый — выбранный, если не сказано иначе. */
    lines: LngLat[][];
    active?: number;
    risky?: GeoJSON.FeatureCollection;
}) {
    const mapColor = useMapColor();

    // Пока маршрута нет, вписываем сами точки: карта следует за формой с
    // первого же выбранного места.
    const fit = useMemo(() => {
        const drawn = lines.flat();
        return bounds(
            drawn.length
                ? drawn
                : [from, to]
                      .filter((p) => p !== null)
                      .map((p) => lngLat(p.point)),
        );
    }, [lines, from, to]);

    return (
        <BaseMap className="size-full" fit={fit} fitPadding={80}>
            {/* Пока маршрут не выбран, карта показывает регион целиком — пусть
                сразу видно, где сервис возит. */}
            <ServiceArea dim={0.4} />
            {lines.map((line, i) =>
                i === active ? null : (
                    <RouteLine
                        key={`alt-${i}`}
                        id={`alt-${i}`}
                        coordinates={line}
                        color={mapColor.muted(0.5)}
                        width={3}
                        casing={false}
                    />
                ),
            )}
            {lines[active] && (
                <RouteLine
                    id="chosen"
                    coordinates={lines[active]}
                    color={mapColor.brand()}
                    width={5}
                />
            )}
            {risky && (
                <Source id="offer-weather" type="geojson" data={risky}>
                    <Layer
                        id="offer-weather-glow"
                        type="circle"
                        paint={{
                            "circle-radius": 14,
                            "circle-blur": 0.7,
                            "circle-opacity": 0.5,
                            "circle-color": [
                                "case",
                                ["==", ["get", "level"], 2],
                                mapColor.destructive(0.6),
                                mapColor.brand3(),
                            ],
                        }}
                    />
                </Source>
            )}
            {from && (
                <PinMarker
                    point={from.point}
                    kind="origin"
                    label={from.label}
                />
            )}
            {to && <PinMarker point={to.point} kind="dest" label={to.label} />}
        </BaseMap>
    );
}
