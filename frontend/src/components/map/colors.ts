"use client";

import { useTheme } from "next-themes";
import { useMemo } from "react";

/**
 * Цвета для слоёв карты. MapLibre понимает только rgb/hsl/hex, а токены
 * дизайн-системы заданы в oklch (а сборка Tailwind ещё и переводит их в lab).
 * Поэтому цвет токена «проявляем» через canvas: браузер сам закрашивает
 * пиксель в любом цветовом пространстве, а мы читаем его RGB. На карте — ровно
 * те же цвета, что в интерфейсе, без хардкода hex.
 *
 * Токен читается не с `<html>`, а со скрытого элемента с классом темы
 * (`.light`/`.dark` в globals.css): при переключении компоненты карты
 * перерисовываются раньше, чем next-themes сменит класс у `<html>`, и с корня
 * прочитались бы цвета прежней темы.
 */

export type MapTheme = "light" | "dark";

const cache = new Map<string, string>();
const probes = new Map<MapTheme, HTMLElement>();
let ctx: CanvasRenderingContext2D | null = null;

function probe(theme: MapTheme): HTMLElement {
    let el = probes.get(theme);
    if (!el?.isConnected) {
        el = document.createElement("div");
        el.className = theme;
        el.hidden = true;
        el.setAttribute("aria-hidden", "true");
        document.body.appendChild(el);
        probes.set(theme, el);
    }
    return el;
}

function resolve(css: string): [number, number, number] | null {
    ctx ??= document
        .createElement("canvas")
        .getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000";
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
}

/** Токен дизайн-системы в теме `theme` → `rgb(...)`/`rgba(...)` для MapLibre. */
export function token(
    name: string,
    alpha = 1,
    theme: MapTheme = "light",
): string {
    const key = `${theme}/${name}/${alpha}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const raw =
        typeof document === "undefined"
            ? ""
            : getComputedStyle(probe(theme)).getPropertyValue(name).trim();
    const rgb = raw ? resolve(raw) : null;
    if (!rgb)
        return alpha < 1 ? `rgba(160,160,170,${alpha})` : "rgb(160,160,170)";
    const out =
        alpha < 1 ? `rgba(${rgb.join(",")},${alpha})` : `rgb(${rgb.join(",")})`;
    cache.set(key, out);
    return out;
}

function palette(theme: MapTheme) {
    const t = (name: string, alpha = 1) => token(name, alpha, theme);
    return {
        brand: (a = 1) => t("--brand", a),
        brand2: (a = 1) => t("--brand-2", a),
        brand3: (a = 1) => t("--brand-3", a),
        muted: (a = 0.55) => t("--muted-foreground", a),
        foreground: (a = 1) => t("--foreground", a),
        background: (a = 1) => t("--background", a),
        chart: (n: 1 | 2 | 3 | 4 | 5, a = 1) => t(`--chart-${n}`, a),
        destructive: (a = 1) => t("--destructive", a),
        success: (a = 1) => t("--success", a),
        /** Обводка линий: тёмная на тёмной подложке, светлая на светлой. */
        casing: (a = 0.85) => t("--background", a),
    };
}

export type MapColors = ReturnType<typeof palette>;

/** Тема, в которой сейчас показывается карта. */
export function useMapTheme(): MapTheme {
    const { resolvedTheme } = useTheme();
    return resolvedTheme === "dark" ? "dark" : "light";
}

/** Цвета слоёв карты в текущей теме; при смене темы слои перекрашиваются. */
export function useMapColor(): MapColors {
    const theme = useMapTheme();
    return useMemo(() => palette(theme), [theme]);
}
