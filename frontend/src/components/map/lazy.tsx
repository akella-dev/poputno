"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * Карты грузятся отдельным куском и только в браузере: MapLibre — самая
 * тяжёлая зависимость фронта, а первый экран (и поисковый робот) прекрасно
 * обходятся без неё. На сервере рисовать карту всё равно нечем.
 */
const placeholder = () => <Skeleton className="size-full rounded-none" />;

export const HeroMap = dynamic(
    () => import("@/components/landing/hero-map").then((m) => m.HeroMap),
    {
        ssr: false,
        loading: () => <div className="absolute inset-0 bg-muted/20" />,
    },
);

export const SearchMap = dynamic(
    () => import("@/components/search/search-map").then((m) => m.SearchMap),
    { ssr: false, loading: placeholder },
);

export const RequestsMap = dynamic(
    () => import("@/components/search/requests-map").then((m) => m.RequestsMap),
    { ssr: false, loading: placeholder },
);

export const OfferMap = dynamic(
    () => import("@/components/offer/offer-map").then((m) => m.OfferMap),
    { ssr: false, loading: placeholder },
);

export const AreaMap = dynamic(
    () => import("@/components/landing/area-map").then((m) => m.AreaMap),
    { ssr: false, loading: placeholder },
);

export const DemandMap = dynamic(
    () => import("@/components/demand/demand-map").then((m) => m.DemandMap),
    { ssr: false, loading: placeholder },
);

export const TripMap = dynamic(
    () => import("@/components/trip/trip-map").then((m) => m.TripMap),
    { ssr: false, loading: placeholder },
);

export const LiveMap = dynamic(
    () => import("@/components/live/live-map").then((m) => m.LiveMap),
    { ssr: false, loading: placeholder },
);
