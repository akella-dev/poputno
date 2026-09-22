"use client";

import {
    Car,
    Flag,
    Footprints,
    Fuel,
    MapPin,
    ParkingCircle,
    Bus,
    Coffee,
    CircleDot,
    Navigation,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Marker } from "react-map-gl/maplibre";

import { cn } from "@/lib/utils";
import type { Point, StopKind } from "@/lib/types";

const ICONS: Record<StopKind | "origin" | "dest" | "you", ReactNode> = {
    door: <Footprints />,
    fuel: <Fuel />,
    bus_stop: <Bus />,
    parking: <ParkingCircle />,
    rest_area: <Coffee />,
    origin: <CircleDot />,
    dest: <Flag />,
    you: <MapPin />,
};

type Tone =
    "brand" | "brand-2" | "brand-3" | "muted" | "success" | "destructive";

const TONE: Record<Tone, string> = {
    brand: "bg-brand text-brand-foreground ring-brand/30",
    "brand-2": "bg-brand-2 text-brand-foreground ring-brand-2/30",
    "brand-3": "bg-brand-3 text-brand-foreground ring-brand-3/30",
    muted: "bg-muted text-foreground ring-border",
    success: "bg-success text-white ring-success/30",
    destructive: "bg-destructive text-white ring-destructive/30",
};

/** Круглая метка с иконкой вида точки и подписью. */
export function PinMarker({
    point,
    kind,
    tone = "brand",
    label,
    size = "md",
    onClick,
}: {
    point: Point;
    kind: StopKind | "origin" | "dest" | "you";
    tone?: Tone;
    label?: string;
    size?: "sm" | "md";
    onClick?: () => void;
}) {
    return (
        <Marker
            longitude={point.lon}
            latitude={point.lat}
            anchor="center"
            onClick={onClick}
        >
            <div className="group flex flex-col items-center gap-1">
                <div
                    className={cn(
                        "flex items-center justify-center rounded-full shadow-lg ring-4 [&_svg]:size-3.5",
                        size === "md" ? "size-7" : "size-5 [&_svg]:size-3",
                        TONE[tone],
                    )}
                >
                    {ICONS[kind]}
                </div>
                {label && (
                    <span className="max-w-40 truncate rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow ring-1 ring-border">
                        {label}
                    </span>
                )}
            </div>
        </Marker>
    );
}

/** Машина в живой поездке: пульсирующая, повёрнутая по курсу. */
export function CarMarker({
    point,
    heading,
    simulated,
}: {
    point: Point;
    heading: number | null;
    simulated?: boolean;
}) {
    const t = useTranslations("map");
    return (
        <Marker longitude={point.lon} latitude={point.lat} anchor="center">
            <div className="relative flex size-10 items-center justify-center">
                <span className="absolute inline-flex size-full animate-pulse-ring rounded-full bg-brand/40" />
                <div className="relative flex size-9 items-center justify-center rounded-full bg-brand text-brand-foreground shadow-xl ring-4 ring-brand/30">
                    {heading !== null ? (
                        <Navigation
                            className="size-4"
                            style={{ transform: `rotate(${heading}deg)` }}
                        />
                    ) : (
                        <Car className="size-4" />
                    )}
                </div>
                {simulated && (
                    <span className="absolute -bottom-5 rounded bg-background/90 px-1 text-[10px] text-muted-foreground ring-1 ring-border">
                        {t("demo")}
                    </span>
                )}
            </div>
        </Marker>
    );
}
