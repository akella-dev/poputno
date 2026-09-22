import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Картинка для соцсетей и мессенджеров: одинаковая рамка у всех страниц,
 * меняются только строки. Рисует satori (next/og) — нужен файл шрифта с
 * кириллицей, системных шрифтов там нет.
 */
export const OG_SIZE = { width: 1200, height: 630 };
export const OG_TYPE = "image/png";

export async function ogImage({
    badge,
    title,
    lines = [],
}: {
    badge: string;
    title: string;
    lines?: string[];
}) {
    const font = await readFile(
        join(process.cwd(), "src/app/fonts/Geist-SemiBold.ttf"),
    );

    return new ImageResponse(
        <div
            style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "64px 72px",
                color: "#f5f3ff",
                backgroundColor: "#13131a",
                backgroundImage:
                    "radial-gradient(1000px 520px at 82% 14%, rgba(139,92,246,0.55), transparent 60%), radial-gradient(760px 420px at 6% 92%, rgba(34,184,207,0.35), transparent 62%)",
            }}
        >
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: 64,
                        height: 64,
                        borderRadius: 20,
                        background:
                            "linear-gradient(135deg, #8b5cf6 0%, #e5308f 55%, #22b8cf 100%)",
                    }}
                >
                    <svg width="40" height="40" viewBox="0 0 32 32">
                        <path
                            d="M6 24c4-11 9.5-4 12-11S25.5 7 27 6"
                            fill="none"
                            stroke="#fff"
                            strokeWidth="3.4"
                            strokeLinecap="round"
                        />
                        <circle cx="15.5" cy="15.5" r="3.2" fill="#fff" />
                    </svg>
                </div>
                <div style={{ fontSize: 34, letterSpacing: -0.5 }}>
                    Попутно · Poputno
                </div>
                <div
                    style={{
                        marginLeft: "auto",
                        fontSize: 22,
                        padding: "10px 20px",
                        borderRadius: 999,
                        border: "1px solid rgba(245,243,255,0.25)",
                        color: "rgba(245,243,255,0.85)",
                    }}
                >
                    {badge}
                </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div
                    style={{
                        fontSize: title.length > 40 ? 68 : 84,
                        lineHeight: 1.05,
                        letterSpacing: -2,
                    }}
                >
                    {title}
                </div>
                {lines.length > 0 && (
                    <div
                        style={{
                            display: "flex",
                            gap: 20,
                            fontSize: 30,
                            color: "rgba(245,243,255,0.75)",
                        }}
                    >
                        {lines.map((line, i) => (
                            <div key={i} style={{ display: "flex", gap: 20 }}>
                                {i > 0 && (
                                    <span
                                        style={{
                                            color: "rgba(245,243,255,0.35)",
                                        }}
                                    >
                                        ·
                                    </span>
                                )}
                                <span>{line}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <svg
                width="1060"
                height="60"
                viewBox="0 0 1060 60"
                style={{ opacity: 0.85 }}
            >
                <path
                    d="M8 44C220 44 240 12 470 12s280 32 582 32"
                    fill="none"
                    stroke="#8b5cf6"
                    strokeWidth="6"
                    strokeLinecap="round"
                />
                <circle
                    cx="8"
                    cy="44"
                    r="10"
                    fill="#13131a"
                    stroke="#22b8cf"
                    strokeWidth="6"
                />
                <circle
                    cx="1052"
                    cy="44"
                    r="10"
                    fill="#13131a"
                    stroke="#e5308f"
                    strokeWidth="6"
                />
            </svg>
        </div>,
        {
            ...OG_SIZE,
            fonts: [
                { name: "Geist", data: font, style: "normal", weight: 600 },
            ],
        },
    );
}
