import { notFound } from "next/navigation";

import { LiveView } from "@/components/live/live-view";
import { pageMetadata } from "@/i18n/metadata";
import { serverApiOrNull } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import { requireMe } from "@/lib/server/session";
import type { TripDetails } from "@/lib/types";

export const generateMetadata = pageMetadata("live", { index: false });

export default async function LivePage({
    params,
}: PageProps<"/[locale]/live/[id]">) {
    const { id } = await params;
    const me = await requireMe(`/live/${id}`);
    const trip = await serverApiOrNull<TripDetails>(`/trips/${id}`);
    if (!trip) notFound();
    return (
        <Prefetched
            data={[
                [["me"], me],
                [["trip", id, "live"], trip],
            ]}
        >
            <LiveView id={id} />
        </Prefetched>
    );
}
