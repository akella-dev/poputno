"use client";

import { useQuery } from "@tanstack/react-query";

import { WeatherCard } from "@/components/weather-card";
import { api } from "@/lib/api";
import type { Weather, WeatherPoint } from "@/lib/types";

/** Погода уже опубликованной поездки: та же карточка, свой источник данных. */
export function WeatherPanel({
    tripId,
    onPoints,
}: {
    tripId: string;
    onPoints?: (points: WeatherPoint[]) => void;
}) {
    const { data, isLoading } = useQuery({
        queryKey: ["weather", tripId],
        queryFn: async () => {
            const w = await api<Weather>(`/trips/${tripId}/weather`);
            if (w.available) onPoints?.(w.points);
            return w;
        },
        staleTime: 10 * 60_000,
    });

    return <WeatherCard data={data} loading={isLoading} />;
}
