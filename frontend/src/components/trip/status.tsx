import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import type { BookingStatus, TripStatus } from "@/lib/types";

type Variant = "default" | "secondary" | "outline" | "destructive";

const TRIP: Record<TripStatus, Variant> = {
    published: "secondary",
    in_progress: "default",
    completed: "outline",
    cancelled: "destructive",
};

const BOOKING: Record<BookingStatus, Variant> = {
    pending: "secondary",
    confirmed: "default",
    rejected: "destructive",
    cancelled: "outline",
    completed: "outline",
};

export function TripStatusBadge({ status }: { status: TripStatus }) {
    const t = useTranslations("status.trip");
    return <Badge variant={TRIP[status]}>{t(status)}</Badge>;
}

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
    const t = useTranslations("status.booking");
    return <Badge variant={BOOKING[status]}>{t(status)}</Badge>;
}
