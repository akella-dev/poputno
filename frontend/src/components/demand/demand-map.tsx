"use client";

import type { ExpressionSpecification } from "maplibre-gl";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
    Layer,
    Popup,
    Source,
    type MapLayerMouseEvent,
} from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { useMapColor } from "@/components/map/colors";
import { PinMarker } from "@/components/map/markers";
import { ServiceArea } from "@/components/map/service-area";
import { useFormat } from "@/lib/format";
import { arc, bounds, lngLat, type LngLat } from "@/lib/geo";
import type { Demand, DemandFlow } from "@/lib/types";

type Hover =
    | { kind: "hex"; lon: number; lat: number; count: number }
    | { kind: "flow"; lon: number; lat: number; flow: DemandFlow };

/**
 * Карта спроса: где ждут попутчиков (шестиугольники) и куда едут (дуги).
 * Направление показывает не стрелка, а насыщенность: дуга разгорается к концу
 * пути и упирается в точку назначения. Дефицит — красный и с насечками, чтобы
 * смысл не держался на одном цвете.
 */
export function DemandMap({
    hexes,
    flows,
    selected,
    onSelect,
}: {
    hexes: Demand["hexagons"];
    flows: DemandFlow[];
    selected: number | null;
    onSelect: (index: number | null) => void;
}) {
    const t = useTranslations("demand");
    const f = useFormat();
    const mapColor = useMapColor();
    const [hover, setHover] = useState<Hover | null>(null);

    const lines = useMemo(
        () => flows.map((flow) => arc(flow.from.point, flow.to.point)),
        [flows],
    );
    const hexData = useMemo<GeoJSON.FeatureCollection>(
        () => ({
            type: "FeatureCollection",
            features: hexes.map((h) => ({
                type: "Feature",
                properties: { count: h.count },
                geometry: h.geometry,
            })),
        }),
        [hexes],
    );
    const flowData = useMemo<GeoJSON.FeatureCollection>(
        () => ({
            type: "FeatureCollection",
            features: flows.map((flow, i) => ({
                type: "Feature",
                properties: {
                    i,
                    demand: flow.demand,
                    deficit: flow.demand > flow.supply ? 1 : 0,
                },
                geometry: { type: "LineString", coordinates: lines[i] },
            })),
        }),
        [flows, lines],
    );
    const endData = useMemo<GeoJSON.FeatureCollection>(
        () => ({
            type: "FeatureCollection",
            features: flows.map((flow, i) => ({
                type: "Feature",
                properties: {
                    i,
                    demand: flow.demand,
                    deficit: flow.demand > flow.supply ? 1 : 0,
                },
                geometry: { type: "Point", coordinates: lngLat(flow.to.point) },
            })),
        }),
        [flows],
    );

    const current = selected === null ? null : (flows[selected] ?? null);
    const fit = useMemo(() => {
        const pts: LngLat[] =
            selected !== null && lines[selected]
                ? lines[selected]
                : lines.flat();
        return bounds(
            pts.length
                ? pts
                : hexes.flatMap((h) => h.geometry.coordinates[0] as LngLat[]),
        );
    }, [lines, selected, hexes]);

    // Не меньше 2: у interpolate точки должны строго возрастать.
    const max = Math.max(2, ...hexes.map((h) => h.count));
    // Выбранное направление гасит остальные: иначе на карте снова клубок.
    const dim = selected === null ? 1 : 0.15;
    const only = (full: number): ExpressionSpecification => [
        "case",
        ["==", ["get", "i"], selected ?? -1],
        full,
        full * dim,
    ];

    function featureAt(e: MapLayerMouseEvent): Hover | null {
        const feature = e.features?.[0];
        if (!feature) return null;
        const at = { lon: e.lngLat.lng, lat: e.lngLat.lat };
        if (feature.layer.id !== "demand-flows-hit")
            return {
                kind: "hex",
                ...at,
                count: Number(feature.properties?.count ?? 0),
            };
        const flow = flows[Number(feature.properties?.i ?? -1)];
        return flow ? { kind: "flow", ...at, flow } : null;
    }

    return (
        <BaseMap
            className="size-full"
            fit={fit}
            fitPadding={70}
            fitMaxZoom={selected === null ? 8 : 9}
            interactiveLayerIds={["demand-flows-hit", "demand-hex-fill"]}
            cursor={hover?.kind === "flow" ? "pointer" : undefined}
            onMouseMove={(e) => setHover(featureAt(e))}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => {
                const at = featureAt(e);
                onSelect(at?.kind === "flow" ? flows.indexOf(at.flow) : null);
            }}
        >
            <ServiceArea dim={0.45} />
            <Source id="demand-hex" type="geojson" data={hexData}>
                <Layer
                    id="demand-hex-fill"
                    type="fill"
                    paint={{
                        "fill-opacity": selected === null ? 1 : 0.35,
                        "fill-color": [
                            "interpolate",
                            ["linear"],
                            ["get", "count"],
                            1,
                            mapColor.brand(0.28),
                            max,
                            mapColor.brand(0.75),
                        ],
                    }}
                />
                <Layer
                    id="demand-hex-line"
                    type="line"
                    paint={{
                        "line-color": mapColor.brand(0.9),
                        "line-width": 0.8,
                        "line-opacity": selected === null ? 1 : 0.3,
                    }}
                />
            </Source>

            <Source
                id="demand-flows"
                type="geojson"
                data={flowData}
                lineMetrics
            >
                {/* Мягкое свечение под дугой: цвет читается и на тонких линиях. */}
                <Layer
                    id="demand-flows-glow"
                    type="line"
                    layout={{ "line-cap": "round" }}
                    paint={{
                        "line-color": [
                            "case",
                            ["==", ["get", "deficit"], 1],
                            mapColor.destructive(),
                            mapColor.success(),
                        ],
                        "line-width": [
                            "interpolate",
                            ["linear"],
                            ["get", "demand"],
                            1,
                            7,
                            10,
                            16,
                        ],
                        "line-blur": 6,
                        "line-opacity": only(0.35),
                    }}
                />
                <Layer
                    id="demand-flows-casing"
                    type="line"
                    layout={{ "line-cap": "round" }}
                    paint={{
                        "line-color": mapColor.casing(),
                        "line-width": [
                            "interpolate",
                            ["linear"],
                            ["get", "demand"],
                            1,
                            3.2,
                            10,
                            8,
                        ],
                        "line-opacity": only(1),
                    }}
                />
                {/* Две линии вместо одной: градиент в MapLibre задаётся на слой,
                    а не на объект, поэтому дефицит и достаток — разные слои. */}
                {/* Нехватка — сигнал, достаток — фон: зелёные дуги приглушены,
                    иначе в режиме «все» красные в них теряются. */}
                {(
                    [
                        ["deficit", 1, mapColor.destructive, 1],
                        ["enough", 0, mapColor.success, 0.7],
                    ] as const
                ).map(([name, flag, color, strength]) => (
                    <Layer
                        key={name}
                        id={`demand-flows-${name}`}
                        type="line"
                        filter={["==", ["get", "deficit"], flag]}
                        layout={{ "line-cap": "round" }}
                        paint={{
                            "line-gradient": [
                                "interpolate",
                                ["linear"],
                                ["line-progress"],
                                0,
                                color(0.35),
                                1,
                                color(1),
                            ],
                            "line-width": [
                                "interpolate",
                                ["linear"],
                                ["get", "demand"],
                                1,
                                2,
                                10,
                                6.5,
                            ],
                            "line-opacity": only(strength),
                        }}
                    />
                ))}
                {/* Насечки на дефицитных дугах: различимо и без различения цвета. */}
                <Layer
                    id="demand-flows-notch"
                    type="line"
                    filter={["==", ["get", "deficit"], 1]}
                    paint={{
                        "line-color": mapColor.casing(),
                        "line-dasharray": [0.4, 1.6],
                        "line-width": [
                            "interpolate",
                            ["linear"],
                            ["get", "demand"],
                            1,
                            1.2,
                            10,
                            3.5,
                        ],
                        "line-opacity": only(0.9),
                    }}
                />
                {/* Невидимая широкая линия: попасть по тонкой дуге иначе трудно. */}
                <Layer
                    id="demand-flows-hit"
                    type="line"
                    paint={{
                        "line-color": mapColor.foreground(),
                        "line-width": 16,
                        "line-opacity": 0,
                    }}
                />
            </Source>

            {/* Точка в конце дуги: видно, куда едут, без стрелок на каждой линии. */}
            <Source id="demand-ends" type="geojson" data={endData}>
                <Layer
                    id="demand-ends-dot"
                    type="circle"
                    paint={{
                        "circle-radius": [
                            "interpolate",
                            ["linear"],
                            ["get", "demand"],
                            1,
                            3.5,
                            10,
                            8,
                        ],
                        "circle-color": [
                            "case",
                            ["==", ["get", "deficit"], 1],
                            mapColor.destructive(),
                            mapColor.success(),
                        ],
                        "circle-stroke-width": 1.5,
                        "circle-stroke-color": mapColor.casing(),
                        "circle-opacity": only(1),
                        "circle-stroke-opacity": only(1),
                    }}
                />
            </Source>

            {current && (
                <>
                    <PinMarker
                        point={current.from.point}
                        kind="origin"
                        tone="muted"
                        size="sm"
                        label={current.from.name}
                    />
                    <PinMarker
                        point={current.to.point}
                        kind="dest"
                        tone={
                            current.demand > current.supply
                                ? "destructive"
                                : "success"
                        }
                        label={current.to.name}
                    />
                </>
            )}

            {hover && (
                <Popup
                    longitude={hover.lon}
                    latitude={hover.lat}
                    closeButton={false}
                    closeOnClick={false}
                    anchor="bottom"
                    offset={12}
                    className="map-hint"
                >
                    {hover.kind === "hex" ? (
                        <div className="flex flex-col text-xs">
                            <span className="font-medium">
                                {t("requests", { count: hover.count })}
                            </span>
                            <span className="text-muted-foreground">
                                {t("fromHere")}
                            </span>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-0.5 text-xs">
                            <span className="flex items-center gap-1 font-medium">
                                {hover.flow.from.name}{" "}
                                <ArrowRight className="size-3 text-muted-foreground" />{" "}
                                {hover.flow.to.name}
                            </span>
                            <span className="text-muted-foreground">
                                {t("flowShort", {
                                    demand: f.seats(hover.flow.demand),
                                    supply: f.seats(hover.flow.supply),
                                })}
                            </span>
                            <span
                                className={
                                    hover.flow.demand > hover.flow.supply
                                        ? "text-destructive"
                                        : "text-success"
                                }
                            >
                                {hover.flow.demand > hover.flow.supply
                                    ? t("missing", {
                                          seats: f.seats(
                                              hover.flow.demand -
                                                  hover.flow.supply,
                                          ),
                                      })
                                    : t("seatsEnough")}
                            </span>
                        </div>
                    )}
                </Popup>
            )}
        </BaseMap>
    );
}
