"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { ServiceArea, useServiceArea } from "@/components/map/service-area";
import { api } from "@/lib/api";
import { decode, type Bounds } from "@/lib/geo";
import type { Overview } from "@/lib/types";

/**
 * Карта рабочего региона для главной: контур с притенением вокруг и сеть
 * ближайших поездок внутри — видно не только границу, но и что внутри неё
 * ездят. Вписываем по обитаемой части: в регион входят арктические острова, и
 * иначе карта уезжает к Земле Франца-Иосифа.
 */
export function AreaMap() {
    const t = useTranslations("home");
    const mapColor = useMapColor();
    const { data } = useServiceArea();
    // Тот же ключ, что у карты в шапке: сеть поездок уже лежит в кэше страницы.
    const { data: overview } = useQuery({
        queryKey: ["overview"],
        queryFn: () => api<Overview>("/overview"),
        staleTime: 60_000,
    });

    const core = data?.core ?? null;
    const fit: Bounds | null = core
        ? [
              [core[0], core[1]],
              [core[2], core[3]],
          ]
        : null;

    const routes = useMemo<GeoJSON.FeatureCollection>(
        () => ({
            type: "FeatureCollection",
            features: (overview?.trips ?? []).map((trip) => ({
                type: "Feature",
                properties: {},
                geometry: {
                    type: "LineString",
                    coordinates: decode(trip.polyline),
                },
            })),
        }),
        [overview],
    );

    return (
        <div className="relative size-full">
            <BaseMap
                className="size-full"
                interactive={false}
                controls={false}
                fit={fit}
                fitPadding={20}
                fitMaxZoom={6}
            >
                <ServiceArea dim={0.7} tint={0.05} />
                <Source id="area-routes" type="geojson" data={routes}>
                    <Layer
                        id="area-routes-line"
                        type="line"
                        layout={{ "line-join": "round", "line-cap": "round" }}
                        paint={{
                            "line-color": mapColor.brand(0.75),
                            "line-width": 1.2,
                        }}
                    />
                </Source>
            </BaseMap>
            {data && data.regions > 0 && (
                <span className="pointer-events-none absolute top-3 left-3 rounded-full border border-brand/30 bg-background/85 px-3 py-1 text-xs text-brand backdrop-blur">
                    {t("areaBadge", { count: data.regions })}
                </span>
            )}
        </div>
    );
}
