import "server-only";

import { dehydrate, QueryClient, type QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { PrefetchBoundary } from "@/lib/prefetch-boundary";

/**
 * Данные, полученные на сервере, — в кэш TanStack Query клиента: компоненты
 * рисуются сразу с ними (и в HTML для поисковиков), без скелетонов и второго
 * запроса.
 */
export function Prefetched({
    data,
    children,
}: {
    data: [QueryKey, unknown][];
    children: ReactNode;
}) {
    const client = new QueryClient();
    for (const [key, value] of data) client.setQueryData(key, value);
    return (
        <PrefetchBoundary state={dehydrate(client)}>
            {children}
        </PrefetchBoundary>
    );
}
