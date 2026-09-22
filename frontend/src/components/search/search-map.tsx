"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { RouteLine } from "@/components/map/layers";
import { PinMarker } from "@/components/map/markers";
import { bounds, decode, lngLat, type LngLat } from "@/lib/geo";
import type { Journey, Match, Place } from "@/lib/types";

type Selection =
    | { kind: "match"; index: number }
    | { kind: "journey"; index: number }
    | null;

export function SearchMap({
    from,
    to,
    matches,
    journeys,
    selection,
}: {
    from: Place;
    to: Place;
    matches: Match[];
    journeys: Journey[];
    selection: Selection;
}) {
    const mapColor = useMapColor();
    const t = useTranslations("map");
    const selectedMatch =
        selection?.kind === "match" ? matches[selection.index] : undefined;
    const selectedJourney =
        selection?.kind === "journey" ? journeys[selection.index] : undefined;
    const legs = useMemo(
        () => selectedJourney?.legs ?? (selectedMatch ? [selectedMatch] : []),
        [selectedJourney, selectedMatch],
    );

    const fit = useMemo(() => {
        const pts: LngLat[] = [lngLat(from.point), lngLat(to.point)];
        for (const leg of legs)
            pts.push(lngLat(leg.pickup.point), lngLat(leg.dropoff.point));
        if (legs.length === 0)
            for (const m of matches.slice(0, 5))
                pts.push(...decode(m.trip.polyline));
        return bounds(pts);
    }, [from, to, legs, matches]);

    return (
        <BaseMap
            className="size-full"
            fit={fit}
            fitPadding={{ top: 70, bottom: 90, left: 90, right: 90 }}
            fitMaxZoom={12}
        >
            {matches.map((m, i) =>
                selectedMatch === m ? null : (
                    <RouteLine
                        key={m.trip_id + i}
                        id={`other-${i}`}
                        polyline={m.trip.polyline}
                        color={mapColor.muted(0.35)}
                        width={2}
                        casing={false}
                    />
                ),
            )}
            {legs.map((leg, i) => (
                <RouteLine
                    key={`sel-${leg.trip_id}-${i}`}
                    id={`sel-${i}`}
                    polyline={leg.trip.polyline}
                    color={i % 2 === 0 ? mapColor.brand() : mapColor.brand3()}
                    width={5}
                />
            ))}
            {legs.length > 0 && (
                <>
                    <RouteLine
                        id="walk-a"
                        coordinates={[
                            lngLat(from.point),
                            lngLat(legs[0].pickup.point),
                        ]}
                        color={mapColor.brand2()}
                        width={2.5}
                        dashed
                    />
                    <RouteLine
                        id="walk-b"
                        coordinates={[
                            lngLat(legs[legs.length - 1].dropoff.point),
                            lngLat(to.point),
                        ]}
                        color={mapColor.brand2()}
                        width={2.5}
                        dashed
                    />
                </>
            )}
            <PinMarker
                point={from.point}
                kind="you"
                tone="muted"
                label={from.label}
            />
            <PinMarker
                point={to.point}
                kind="dest"
                tone="muted"
                label={to.label}
            />
            {legs.map((leg, i) => (
                <PinMarker
                    key={`p${i}`}
                    point={leg.pickup.point}
                    kind={leg.pickup.kind}
                    tone="brand-2"
                    label={
                        i === 0
                            ? t("pickup", { label: leg.pickup.label })
                            : t("transfer")
                    }
                />
            ))}
            {legs.length > 0 && (
                <PinMarker
                    point={legs[legs.length - 1].dropoff.point}
                    kind={legs[legs.length - 1].dropoff.kind}
                    tone="brand-3"
                    label={t("dropoff", {
                        label: legs[legs.length - 1].dropoff.label,
                    })}
                />
            )}
        </BaseMap>
    );
}
