"use client";

import {
    HydrationBoundary,
    useQueryClient,
    type DehydratedState,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

/**
 * HydrationBoundary, который не откладывает пустые запросы.
 *
 * Запрос, уже заведённый в кэше, HydrationBoundary наполняет в эффекте —
 * чтобы не перерисовать посреди рендера тех, кто показывает его прежние
 * данные. Но «кто я» заводит шапка раньше страницы, ещё без данных, а на
 * сервере эффектов нет: страница рисовалась бы без пользователя, браузер —
 * с ним, и React ругался на расхождение HTML. Пустой запрос показывать
 * нечему — его наполняем сразу, остальное делает HydrationBoundary как обычно.
 */
export function PrefetchBoundary({
    state,
    children,
}: {
    state: DehydratedState;
    children: ReactNode;
}) {
    const client = useQueryClient();
    useState(() => {
        const cache = client.getQueryCache();
        for (const query of state.queries) {
            const existing = cache.get(query.queryHash);
            if (existing && existing.state.data === undefined) {
                client.setQueryData(query.queryKey, query.state.data, {
                    updatedAt: query.state.dataUpdatedAt,
                });
            }
        }
    });

    return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}
