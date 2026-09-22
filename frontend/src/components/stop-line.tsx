import {
    Bus,
    Footprints,
    Coffee,
    Fuel,
    MapPin,
    ParkingCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { useFormat } from "@/lib/format";
import type { StopKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<string, typeof MapPin> = {
    door: MapPin,
    fuel: Fuel,
    bus_stop: Bus,
    parking: ParkingCircle,
    rest_area: Coffee,
};

/** Строка точки посадки/высадки: вид точки, подпись и как до неё добраться. */
export function StopLine({
    label,
    near,
    kind,
    walkS,
    access,
    direction,
    className,
}: {
    label: string;
    near?: string | null;
    kind: StopKind | null;
    walkS: number;
    access: "walk" | "transit";
    direction: "to" | "from";
    className?: string;
}) {
    const t = useTranslations("stop");
    const f = useFormat();
    const Icon = KIND_ICON[kind ?? "door"] ?? MapPin;
    const reach =
        walkS < 60
            ? null
            : access === "transit"
              ? t(direction === "to" ? "transitTo" : "transitFrom", {
                    time: f.minutes(walkS),
                })
              : t("walk", { time: f.minutes(walkS) });
    return (
        <div
            className={cn("flex min-w-0 items-start gap-2 text-sm", className)}
        >
            <Icon className="mt-0.5 size-3.5 shrink-0 text-brand-2" />
            <div className="min-w-0">
                <span className="truncate">{label}</span>
                {near && kind !== "door" && (
                    <span className="text-muted-foreground">
                        {" "}
                        · {t("near", { place: near })}
                    </span>
                )}
                {reach && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        {access === "transit" ? (
                            <Bus className="size-3" />
                        ) : (
                            <Footprints className="size-3" />
                        )}
                        {reach}
                    </span>
                )}
            </div>
        </div>
    );
}
