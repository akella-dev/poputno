import { Coins, Info } from "lucide-react";
import { useTranslations } from "next-intl";

import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { useFormat } from "@/lib/format";
import type { Cost, PassengerPrice } from "@/lib/types";

/**
 * Честная цена «на пальцах»: из чего складываются расходы водителя, какой из
 * них потолок места и сколько из этого приходится на отрезок пассажира.
 */
export function PriceBreakdown({
    cost,
    tripPrice,
    passenger,
}: {
    cost: Cost;
    tripPrice: number;
    passenger?: PassengerPrice | null;
}) {
    const t = useTranslations("price");
    const f = useFormat();
    const unit = t(cost.fuel === "electric" ? "kwh" : "litres");
    const rows: [string, string][] = [
        [
            t("fuel", {
                used: f.number(cost.fuel_used),
                unit,
                price: f.price(cost.fuel_price),
                fuel: f.fuel(cost.fuel),
                consumption: cost.consumption,
            }),
            f.price(cost.fuel_rub),
        ],
    ];
    if (cost.toll_rub > 0)
        rows.push([
            t("toll", { km: Math.round(cost.toll_km) }),
            f.price(cost.toll_rub),
        ]);

    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-border/60 bg-card/50 p-5">
            <div className="flex items-center gap-2 font-medium">
                <Coins className="size-4 text-brand" />
                {t("title")}
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Info className="size-3.5 text-muted-foreground" />
                    </TooltipTrigger>
                    <TooltipContent className="max-w-72">
                        {t("hint")}
                    </TooltipContent>
                </Tooltip>
            </div>
            <dl className="flex flex-col gap-2 text-sm">
                {rows.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="shrink-0 tabular-nums">{value}</dd>
                    </div>
                ))}
                <div className="flex justify-between gap-4 border-t border-border/60 pt-2">
                    <dt>{t("total")}</dt>
                    <dd className="tabular-nums">{f.price(cost.total_rub)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">
                        {t("split", {
                            parts: cost.seats + 1,
                            seats: cost.seats,
                        })}
                    </dt>
                    <dd className="tabular-nums">≤ {f.price(cost.seat_cap)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">
                        {t("driverPrice")}
                    </dt>
                    <dd className="font-medium tabular-nums">
                        {f.price(tripPrice)}
                    </dd>
                </div>
            </dl>
            {passenger && (
                <div className="flex flex-col gap-2 rounded-xl bg-brand/10 p-3 text-sm ring-1 ring-brand/20">
                    <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">
                            {t("share", {
                                percent: Math.round(passenger.share * 100),
                            })}
                        </span>
                        <span className="tabular-nums">
                            {f.price(passenger.base)}
                        </span>
                    </div>
                    {passenger.detour > 0 && (
                        <div className="flex justify-between gap-4">
                            <span className="text-muted-foreground">
                                {t("detour")}
                            </span>
                            <span className="tabular-nums">
                                {f.price(passenger.detour)}
                            </span>
                        </div>
                    )}
                    <div className="flex justify-between gap-4 font-medium">
                        <span>{t("result", { seats: passenger.seats })}</span>
                        <span className="tabular-nums">
                            {f.price(passenger.price)}
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}
