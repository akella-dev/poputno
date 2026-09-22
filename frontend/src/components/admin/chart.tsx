"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Графики админки — свои, на SVG и div-ах.
 *
 * Библиотека графиков весит больше, чем вся эта страница, и всё равно
 * пришлось бы перекрашивать её под токены темы. Здесь цвет берётся от
 * `currentColor`, поэтому тёмная тема работает сама собой.
 */

type Datum = { label: string; value: number; extra?: number };

/** Заливка под линией: динамика за период. */
export function Area({
    data,
    className,
    format = (v) => String(v),
}: {
    data: Datum[];
    className?: string;
    format?: (value: number) => string;
}) {
    const [hover, setHover] = useState<number | null>(null);
    if (data.length === 0) return null;

    const max = Math.max(...data.map((d) => d.value), 1);
    const step = data.length > 1 ? 100 / (data.length - 1) : 100;
    const y = (value: number) => 40 - (value / max) * 36;
    const line = data
        .map((d, i) => `${i === 0 ? "M" : "L"}${i * step},${y(d.value)}`)
        .join(" ");
    const active = hover === null ? null : data[hover];

    return (
        <div
            className={cn(
                "relative flex min-h-32 flex-col text-brand",
                className,
            )}
        >
            <svg
                viewBox="0 0 100 40"
                preserveAspectRatio="none"
                className="min-h-0 w-full flex-1"
                aria-hidden
            >
                <defs>
                    <linearGradient id="admin-area" x1="0" y1="0" x2="0" y2="1">
                        <stop
                            offset="0%"
                            stopColor="currentColor"
                            stopOpacity="0.35"
                        />
                        <stop
                            offset="100%"
                            stopColor="currentColor"
                            stopOpacity="0"
                        />
                    </linearGradient>
                </defs>
                {[0.25, 0.5, 0.75].map((t) => (
                    <line
                        key={t}
                        x1="0"
                        x2="100"
                        y1={40 * t}
                        y2={40 * t}
                        className="stroke-border"
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                    />
                ))}
                <path
                    d={`${line} L100,40 L0,40 Z`}
                    fill="url(#admin-area)"
                    stroke="none"
                />
                <path
                    d={line}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                />
                {hover !== null && (
                    <line
                        x1={hover * step}
                        x2={hover * step}
                        y1="0"
                        y2="40"
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        vectorEffect="non-scaling-stroke"
                    />
                )}
            </svg>
            {/* Невидимые колонки поверх: наведение без искажения самой картинки. */}
            <div className="absolute inset-0 flex">
                {data.map((d, i) => (
                    <button
                        key={d.label}
                        type="button"
                        tabIndex={-1}
                        aria-hidden
                        className="h-full flex-1"
                        onMouseEnter={() => setHover(i)}
                        onMouseLeave={() => setHover(null)}
                    />
                ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                <span>{data[0].label}</span>
                {active ? (
                    <span className="font-medium text-foreground">
                        {active.label}: {format(active.value)}
                    </span>
                ) : (
                    <span>{format(max)}</span>
                )}
                <span>{data[data.length - 1].label}</span>
            </div>
        </div>
    );
}

/** Столбики: нагрузка по часам, ошибки поверх той же колонки. */
export function Bars({
    data,
    className,
    format = (v) => String(v),
    extraLabel,
}: {
    data: Datum[];
    className?: string;
    format?: (value: number) => string;
    extraLabel?: string;
}) {
    const max = Math.max(...data.map((d) => d.value), 1);

    return (
        <div className={cn("flex min-h-32 items-end gap-px", className)}>
            {data.map((d) => (
                <div
                    key={d.label}
                    className="group relative flex h-full flex-1 items-end"
                    title={`${d.label}: ${format(d.value)}${
                        d.extra ? ` · ${extraLabel} ${d.extra}` : ""
                    }`}
                >
                    <div
                        className="w-full rounded-t-sm bg-brand/70 transition-colors group-hover:bg-brand"
                        style={{
                            height: `${Math.max((d.value / max) * 100, 2)}%`,
                        }}
                    >
                        {!!d.extra && (
                            <div
                                className="w-full rounded-t-sm bg-destructive"
                                style={{
                                    height: `${Math.min((d.extra / Math.max(d.value, 1)) * 100, 100)}%`,
                                }}
                            />
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}

/** Воронка: каждый шаг — доля от первого. */
export function Funnel({
    steps,
    format,
    className,
}: {
    steps: { label: string; value: number }[];
    format: (value: number) => string;
    className?: string;
}) {
    const first = steps[0]?.value || 0;

    return (
        <div className={cn("flex flex-col justify-between gap-3", className)}>
            {steps.map((step) => {
                const share = first > 0 ? (step.value / first) * 100 : 0;
                return (
                    <div key={step.label} className="flex flex-col gap-1">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="truncate">{step.label}</span>
                            <span className="font-medium tabular-nums">
                                {format(step.value)}
                            </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                            <div
                                className="h-full rounded-full bg-brand transition-[width] duration-500"
                                style={{ width: `${Math.max(share, 1)}%` }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

/** Микрографик в карточке: форма важнее значений. */
export function Sparkline({ values }: { values: number[] }) {
    if (values.length < 2) return null;
    const max = Math.max(...values, 1);
    const step = 100 / (values.length - 1);

    return (
        <svg
            viewBox="0 0 100 20"
            preserveAspectRatio="none"
            className="h-6 w-full text-brand"
            aria-hidden
        >
            <path
                d={values
                    .map(
                        (v, i) =>
                            `${i === 0 ? "M" : "L"}${i * step},${20 - (v / max) * 18}`,
                    )
                    .join(" ")}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
            />
        </svg>
    );
}
