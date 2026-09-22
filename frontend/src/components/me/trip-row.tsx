import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";

import { RouteThumb } from "@/components/route-thumb";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";

/** Строка поездки в кабинете: мини-карта маршрута, даты и то, что важно сейчас. */
export function TripRow({
    href,
    polyline,
    from,
    to,
    at,
    until,
    right,
    children,
}: {
    href: string;
    polyline?: string;
    from: string;
    to: string;
    at: string;
    until?: string;
    right?: ReactNode;
    children?: ReactNode;
}) {
    const f = useFormat();
    return (
        <Link
            href={href}
            className="flex items-center gap-4 rounded-2xl border border-border/60 bg-card/50 p-3 transition-colors hover:border-brand/40 hover:bg-card"
        >
            {polyline && (
                <RouteThumb
                    polyline={polyline}
                    className="hidden size-20 shrink-0 sm:block"
                />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-sm text-muted-foreground first-letter:uppercase">
                    {f.relativeDay(at)}, {f.time(at)}
                    {until && ` → ${f.time(until)}`}
                </span>
                <span className="flex items-center gap-2 font-medium">
                    {from}{" "}
                    <ArrowRight className="size-3.5 text-muted-foreground" />{" "}
                    {to}
                </span>
                {children}
            </div>
            {right && (
                <div className="flex shrink-0 flex-col items-end gap-1">
                    {right}
                </div>
            )}
        </Link>
    );
}
