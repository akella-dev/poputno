import type { MetadataRoute } from "next";

// Манифест общий для обоих языков: имя бренда одно, а тексты страниц —
// в messages. `start_url: "/"` уводит на русскую версию, английскую браузер
// найдёт по hreflang.
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: "Попутно · Poputno",
        short_name: "Попутно",
        description:
            "Совместные поездки по маршруту: попутки, которые проезжают мимо вас.",
        start_url: "/",
        display: "standalone",
        background_color: "#fcfcfe",
        theme_color: "#7e50e1",
        icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
    };
}
