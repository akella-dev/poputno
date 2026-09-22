"use client";

import { useMemo, useState } from "react";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { RouteLine } from "@/components/map/layers";
import { CarMarker, PinMarker } from "@/components/map/markers";
import { bounds, decode, type LngLat } from "@/lib/geo";
import type { LivePosition, Point, StopKind } from "@/lib/types";

type Stop = {
    key: string;
    point: Point;
    kind: StopKind;
    type: "pickup" | "dropoff";
    label?: string;
    mine?: boolean;
};

export function LiveMap({
    polyline,
    origin,
    dest,
    track,
    position,
    stops,
    follow,
}: {
    polyline: string;
    origin: Point;
    dest: Point;
    track: [number, number][];
    position: LivePosition | null;
    stops: Stop[];
    follow: boolean;
}) {
    const mapColor = useMapColor();
    const route = useMemo(() => decode(polyline), [polyline]);
    const passed = useMemo<LngLat[]>(
        () => track.map(([lat, lon]) => [lon, lat]),
        [track],
    );
    // Следим за машиной: вписываем её и ближайшую окрестность; иначе — весь маршрут.
    const [initial] = useState(() => bounds(route));
    const fit =
        follow && position
            ? bounds([
                  [position.lon - 0.08, position.lat - 0.05],
                  [position.lon + 0.08, position.lat + 0.05],
              ])
            : initial;

    return (
        <BaseMap
            className="size-full"
            fit={fit}
            fitPadding={60}
            fitMaxZoom={14}
        >
            <RouteLine
                id="live-route"
                coordinates={route}
                color={mapColor.brand()}
                width={5}
                opacity={0.55}
            />
            {passed.length > 1 && (
                <RouteLine
                    id="live-track"
                    coordinates={passed}
                    color={mapColor.brand2()}
                    width={5}
                />
            )}
            <PinMarker point={origin} kind="origin" size="sm" tone="muted" />
            <PinMarker point={dest} kind="dest" tone="brand" />
            {stops.map((s) => (
                <PinMarker
                    key={s.key}
                    point={s.point}
                    kind={s.kind}
                    tone={s.type === "pickup" ? "brand-2" : "brand-3"}
                    size={s.mine ? "md" : "sm"}
                    label={s.mine ? s.label : undefined}
                />
            ))}
            {position && (
                <CarMarker
                    point={{ lat: position.lat, lon: position.lon }}
                    heading={position.heading}
                    simulated={position.simulated}
                />
            )}
        </BaseMap>
    );
}
