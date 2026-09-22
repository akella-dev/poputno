import { decode } from "@/lib/geo";
import { cn } from "@/lib/utils";

/** Мини-карта маршрута без тайлов: SVG-контур в цветах бренда. */
export function RouteThumb({
    polyline,
    className,
}: {
    polyline: string;
    className?: string;
}) {
    const pts = decode(polyline);
    if (pts.length < 2) return null;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [
        Math.min(...xs),
        Math.max(...xs),
        Math.min(...ys),
        Math.max(...ys),
    ];
    const span = Math.max(maxX - minX, (maxY - minY) * 1.7, 1e-6);
    const pad = 8;
    const scale = (100 - pad * 2) / span;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const d = pts
        .map(
            ([x, y], i) =>
                `${i ? "L" : "M"}${(50 + (x - cx) * scale).toFixed(1)},${(50 - (y - cy) * scale * 1.7).toFixed(1)}`,
        )
        .join(" ");
    const [sx, sy] = [
        50 + (pts[0][0] - cx) * scale,
        50 - (pts[0][1] - cy) * scale * 1.7,
    ];
    const [ex, ey] = [
        50 + (pts[pts.length - 1][0] - cx) * scale,
        50 - (pts[pts.length - 1][1] - cy) * scale * 1.7,
    ];
    return (
        <svg
            viewBox="0 0 100 100"
            className={cn("rounded-xl bg-muted/40", className)}
            aria-hidden
        >
            <defs>
                <linearGradient id="thumb" x1="0" x2="1">
                    <stop offset="0" stopColor="var(--brand-2)" />
                    <stop offset="1" stopColor="var(--brand)" />
                </linearGradient>
            </defs>
            <path
                d={d}
                fill="none"
                stroke="url(#thumb)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle cx={sx} cy={sy} r="3.5" fill="var(--brand-2)" />
            <circle cx={ex} cy={ey} r="3.5" fill="var(--brand-3)" />
        </svg>
    );
}
