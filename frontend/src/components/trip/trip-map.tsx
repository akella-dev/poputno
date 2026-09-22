"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { RouteLine } from "@/components/map/layers";
import { PinMarker } from "@/components/map/markers";
import { bounds, decode, lngLat } from "@/lib/geo";
import type {
    Hub,
    Match,
    Place,
    Trip,
    TripStop,
    WeatherPoint,
} from "@/lib/types";

export function TripMap({
    trip,
    hubs,
    stops,
    match,
    ends,
    weather,
}: {
    trip: Trip;
    hubs: Hub[];
    stops: TripStop[];
    match?: Omit<Match, "trip"> | null;
    ends?: { from: Place; to: Place } | null;
    weather?: WeatherPoint[];
}) {
    const mapColor = useMapColor();
    const t = useTranslations("map");
    const line = useMemo(() => decode(trip.polyline), [trip.polyline]);
    const fit = useMemo(
        () =>
            bounds([
                ...line,
                ...(ends
                    ? [lngLat(ends.from.point), lngLat(ends.to.point)]
                    : []),
            ]),
        [line, ends],
    );

    const risky = useMemo<GeoJSON.FeatureCollection>(
        () => ({
            type: "FeatureCollection",
            features: (weather ?? [])
                .filter((p) => p.risks.length > 0)
                .map((p) => ({
                    type: "Feature",
                    properties: {
                        level: Math.max(...p.risks.map((r) => r.level)),
                    },
                    geometry: { type: "Point", coordinates: lngLat(p.point) },
                })),
        }),
        [weather],
    );

    return (
        <BaseMap
            className="size-full"
            fit={fit}
            fitPadding={80}
            initialView={{
                longitude: line[0]?.[0] ?? 35,
                latitude: line[0]?.[1] ?? 57,
                zoom: 6,
            }}
        >
            <RouteLine
                id="trip"
                coordinates={line}
                color={mapColor.brand()}
                width={5}
            />
            {match && ends && (
                <>
                    <RouteLine
                        id="walk-a"
                        coordinates={[
                            lngLat(ends.from.point),
                            lngLat(match.pickup.point),
                        ]}
                        color={mapColor.brand2()}
                        width={2.5}
                        dashed
                    />
                    <RouteLine
                        id="walk-b"
                        coordinates={[
                            lngLat(match.dropoff.point),
                            lngLat(ends.to.point),
                        ]}
                        color={mapColor.brand2()}
                        width={2.5}
                        dashed
                    />
                </>
            )}
            <Source id="weather-risk" type="geojson" data={risky}>
                <Layer
                    id="weather-risk-glow"
                    type="circle"
                    paint={{
                        "circle-radius": 14,
                        "circle-blur": 0.7,
                        "circle-color": [
                            "case",
                            ["==", ["get", "level"], 2],
                            mapColor.destructive(0.6),
                            mapColor.brand3(),
                        ],
                        "circle-opacity": 0.5,
                    }}
                />
            </Source>
            {hubs
                .filter(
                    (h) =>
                        h.name !== trip.origin.label &&
                        h.name !== trip.dest.label,
                )
                .slice(0, 30)
                .map((h) => {
                    const idx = Math.min(
                        line.length - 1,
                        Math.round(
                            (h.offset_s / trip.duration_s) * (line.length - 1),
                        ),
                    );
                    const p = line[idx];
                    return p ? (
                        <PinMarker
                            key={h.place_id}
                            point={{ lat: p[1], lon: p[0] }}
                            kind="origin"
                            tone="muted"
                            size="sm"
                        />
                    ) : null;
                })}
            <PinMarker
                point={trip.origin.point}
                kind="origin"
                tone="brand"
                label={trip.origin.label}
            />
            <PinMarker
                point={trip.dest.point}
                kind="dest"
                tone="brand"
                label={trip.dest.label}
            />
            {stops.map((s) => (
                <PinMarker
                    key={s.booking_id + s.type}
                    point={s.point}
                    kind={s.kind ?? "door"}
                    tone={s.type === "pickup" ? "brand-2" : "brand-3"}
                    size="sm"
                />
            ))}
            {match && ends && (
                <>
                    <PinMarker
                        point={ends.from.point}
                        kind="you"
                        tone="muted"
                        label={ends.from.label}
                    />
                    <PinMarker
                        point={ends.to.point}
                        kind="dest"
                        tone="muted"
                        label={ends.to.label}
                    />
                    <PinMarker
                        point={match.pickup.point}
                        kind={match.pickup.kind}
                        tone="brand-2"
                        label={t("pickup", { label: match.pickup.label })}
                    />
                    <PinMarker
                        point={match.dropoff.point}
                        kind={match.dropoff.kind}
                        tone="brand-3"
                        label={t("dropoff", { label: match.dropoff.label })}
                    />
                </>
            )}
        </BaseMap>
    );
}
