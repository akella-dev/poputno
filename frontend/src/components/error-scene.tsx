import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Сцена страницы ошибки: большой код, иллюстрация «маршрута» и действия.
 * Без хуков и контекстов — годится и для global-error, где нет ни провайдеров,
 * ни переводов.
 */
export function ErrorScene({
    code,
    variant,
    title,
    text,
    children,
    className,
}: {
    code: string;
    variant: "lost" | "broken";
    title: ReactNode;
    text: ReactNode;
    children?: ReactNode;
    className?: string;
}) {
    return (
        <section
            className={cn(
                "relative isolate flex flex-1 items-center justify-center overflow-hidden px-4 py-16",
                className,
            )}
        >
            <div className="bg-grid mask-fade-y pointer-events-none absolute inset-0 -z-10 opacity-60" />
            <div className="pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[36rem] -translate-1/2 rounded-full bg-brand/10 blur-3xl" />
            <div className="flex w-full max-w-lg animate-reveal-in flex-col items-center gap-6 text-center [--reveal-y:12px]">
                <div className="relative w-full max-w-sm">
                    <span
                        aria-hidden
                        className="text-gradient absolute inset-x-0 top-1/2 -translate-y-1/2 text-[7.5rem] leading-none font-bold tracking-tighter opacity-15 select-none sm:text-[9rem]"
                    >
                        {code}
                    </span>
                    {variant === "lost" ? <LostRoute /> : <BrokenRoute />}
                </div>
                <div className="flex flex-col gap-2">
                    <p className="font-mono text-xs tracking-widest text-brand uppercase">
                        {code}
                    </p>
                    <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                        {title}
                    </h1>
                    <p className="text-sm text-pretty text-muted-foreground sm:text-base">
                        {text}
                    </p>
                </div>
                {children && (
                    <div className="flex flex-wrap justify-center gap-2">
                        {children}
                    </div>
                )}
            </div>
        </section>
    );
}

/** Маршрут уходит в никуда: пунктир обрывается у метки со знаком вопроса. */
function LostRoute() {
    return (
        <svg viewBox="0 0 320 170" className="relative w-full" aria-hidden>
            <defs>
                <linearGradient id="route-lost" x1="0" x2="1">
                    <stop offset="0" stopColor="var(--brand-2)" />
                    <stop offset="1" stopColor="var(--brand)" />
                </linearGradient>
            </defs>
            <path
                d="M20 140 C 70 140, 70 80, 120 84 S 180 128, 214 96"
                fill="none"
                stroke="url(#route-lost)"
                strokeWidth="5"
                strokeLinecap="round"
            />
            <path
                d="M214 96 C 232 80, 244 66, 252 58"
                fill="none"
                stroke="var(--brand)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray="1 11"
                opacity="0.7"
            />
            <circle
                cx="20"
                cy="140"
                r="8"
                fill="var(--background)"
                stroke="var(--brand-2)"
                strokeWidth="4"
            />
            <g className="animate-float">
                <path
                    d="M268 12 c-17 0-30 13-30 29 0 22 30 49 30 49 s30-27 30-49 c0-16-13-29-30-29z"
                    fill="var(--brand)"
                />
                <text
                    x="268"
                    y="52"
                    textAnchor="middle"
                    fontSize="28"
                    fontWeight="700"
                    fill="var(--brand-foreground)"
                    fontFamily="inherit"
                >
                    ?
                </text>
            </g>
            <ellipse
                cx="268"
                cy="104"
                rx="14"
                ry="3"
                fill="var(--foreground)"
                opacity="0.12"
            />
        </svg>
    );
}

/** Маршрут разорван: между кусками — «молния» поломки и знак внимания. */
function BrokenRoute() {
    return (
        <svg viewBox="0 0 320 170" className="relative w-full" aria-hidden>
            <defs>
                <linearGradient id="route-broken" x1="0" x2="1">
                    <stop offset="0" stopColor="var(--brand-2)" />
                    <stop offset="1" stopColor="var(--brand-3)" />
                </linearGradient>
            </defs>
            <path
                d="M20 130 C 60 130, 80 96, 128 96"
                fill="none"
                stroke="url(#route-broken)"
                strokeWidth="5"
                strokeLinecap="round"
            />
            <path
                d="M192 96 C 240 96, 262 60, 300 60"
                fill="none"
                stroke="var(--brand-3)"
                strokeWidth="5"
                strokeLinecap="round"
                opacity="0.55"
            />
            <path
                d="M136 80 l18 18 -12 4 20 20"
                fill="none"
                stroke="var(--destructive)"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle
                cx="20"
                cy="130"
                r="8"
                fill="var(--background)"
                stroke="var(--brand-2)"
                strokeWidth="4"
            />
            <circle
                cx="300"
                cy="60"
                r="8"
                fill="var(--background)"
                stroke="var(--brand-3)"
                strokeWidth="4"
                opacity="0.55"
            />
            <g className="animate-float">
                <path
                    d="M160 18 L186 64 L134 64 Z"
                    fill="var(--destructive)"
                    strokeLinejoin="round"
                />
                <rect
                    x="157.5"
                    y="32"
                    width="5"
                    height="17"
                    rx="2.5"
                    fill="var(--background)"
                />
                <circle cx="160" cy="56" r="3" fill="var(--background)" />
            </g>
        </svg>
    );
}
