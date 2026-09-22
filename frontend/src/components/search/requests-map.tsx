"use client";

import { useMemo } from "react";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { RouteLine } from "@/components/map/layers";
import { PinMarker } from "@/components/map/markers";
import { bounds, decode, lngLat, type LngLat } from "@/lib/geo";
import type { Place, RequestOffer } from "@/lib/types";

/**
 * Маршрут водителя и попутчики вдоль него. Выбранный показан полностью —
 * с посадкой и высадкой, остальные обозначены точкой ожидания.
 */
export function RequestsMap({
    from,
    to,
    polyline,
    offers,
    selected,
    onSelect,
}: {
    from: Place;
    to: Place;
    polyline?: string;
    offers: RequestOffer[];
    selected: number | null;
    onSelect: (index: number) => void;
}) {
    const mapColor = useMapColor();
    const current = selected === null ? undefined : offers[selected];

    const fit = useMemo(() => {
        const pts: LngLat[] = polyline
            ? decode(polyline)
            : [lngLat(from.point), lngLat(to.point)];
        if (current)
            pts.push(lngLat(current.origin.point), lngLat(current.dest.point));
        return bounds(pts);
    }, [from, to, polyline, current]);

    return (
        <BaseMap
            className="size-full"
            fit={fit}
            fitPadding={{ top: 70, bottom: 90, left: 90, right: 90 }}
            fitMaxZoom={12}
        >
            {polyline && (
                <RouteLine
                    id="driver-route"
                    polyline={polyline}
                    color={mapColor.brand()}
                    width={5}
                />
            )}
            {current && (
                <RouteLine
                    id="offer-leg"
                    coordinates={[
                        lngLat(current.origin.point),
                        lngLat(current.dest.point),
                    ]}
                    color={mapColor.brand3()}
                    width={2.5}
                    dashed
                />
            )}
            <PinMarker
                point={from.point}
                kind="origin"
                tone="muted"
                label={from.label}
            />
            <PinMarker
                point={to.point}
                kind="dest"
                tone="muted"
                label={to.label}
            />
            {offers.map((offer, i) =>
                i === selected ? null : (
                    <PinMarker
                        key={offer.id}
                        point={offer.origin.point}
                        kind="you"
                        tone="brand-2"
                        size="sm"
                        onClick={() => onSelect(i)}
                    />
                ),
            )}
            {current && (
                <>
                    <PinMarker
                        point={current.origin.point}
                        kind="you"
                        tone="brand-2"
                        label={current.origin.label}
                    />
                    <PinMarker
                        point={current.dest.point}
                        kind="dest"
                        tone="brand-3"
                        label={current.dest.label}
                    />
                </>
            )}
        </BaseMap>
    );
}
