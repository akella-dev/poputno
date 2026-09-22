"use client";

import type { StyleSpecification } from "maplibre-gl";
import { token, type MapTheme } from "./colors";

/**
 * Стили OpenFreeMap (без ключей и лимитов): Positron для светлой темы, Dark —
 * для тёмной. Доработки:
 *  - подписи на языке сайта: `name:ru` или `name:en`, иначе исходное имя;
 *  - фон тёмной карты — из палитры дизайн-системы, карта не выбивается из
 *    интерфейса (светлый Positron и так нейтральный);
 *  - без иконки circle-11 тёмного стиля: её нет в спрайте, MapLibre ругался бы
 *    на каждый тайл.
 */
const STYLE_URL: Record<MapTheme, string> = {
    light: "https://tiles.openfreemap.org/styles/positron",
    dark: "https://tiles.openfreemap.org/styles/dark",
};

// Запасная подпись: для русского — кириллица из тайлов, для английского — латиница.
const LABEL: Record<string, unknown[]> = {
    ru: [
        "coalesce",
        ["get", "name:ru"],
        ["get", "name:nonlatin"],
        ["get", "name"],
    ],
    en: [
        "coalesce",
        ["get", "name:en"],
        ["get", "name:latin"],
        ["get", "name"],
    ],
};

const pending = new Map<string, Promise<StyleSpecification>>();

export function loadMapStyle(
    theme: MapTheme,
    locale: string,
): Promise<StyleSpecification> {
    const key = `${theme}/${locale}`;
    let style = pending.get(key);
    if (!style) {
        style = fetch(STYLE_URL[theme])
            .then((r) => r.json() as Promise<StyleSpecification>)
            .then((s) => patch(s, theme, LABEL[locale] ?? LABEL.ru))
            .catch((e) => {
                pending.delete(key);
                throw e;
            });
        pending.set(key, style);
    }
    return style;
}

function patch(
    style: StyleSpecification,
    theme: MapTheme,
    label: unknown[],
): StyleSpecification {
    for (const layer of style.layers) {
        if (layer.type === "symbol" && layer.layout?.["text-field"]) {
            const field = JSON.stringify(layer.layout["text-field"]);
            if (field.includes("name")) {
                (layer.layout as Record<string, unknown>)["text-field"] = label;
            }
        }
        if (
            layer.type === "symbol" &&
            JSON.stringify(layer.layout?.["icon-image"] ?? "").includes(
                "circle-11",
            )
        ) {
            delete (layer.layout as Record<string, unknown>)["icon-image"];
        }
        if (layer.type === "background" && theme === "dark") {
            (layer.paint as Record<string, unknown>)["background-color"] =
                token("--background", 1, theme);
        }
    }
    return style;
}
