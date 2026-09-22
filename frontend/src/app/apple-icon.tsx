import { ImageResponse } from "next/og";

// Иконка для iOS: там нет SVG-фавикона, нужен растр с непрозрачным фоном.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
    return new ImageResponse(
        <div
            style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background:
                    "linear-gradient(135deg, #8b5cf6 0%, #e5308f 55%, #22b8cf 100%)",
            }}
        >
            <svg width="120" height="120" viewBox="0 0 32 32">
                <path
                    d="M6 24c4-11 9.5-4 12-11S25.5 7 27 6"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                />
                <circle cx="15.5" cy="15.5" r="3.2" fill="#fff" />
            </svg>
        </div>,
        size,
    );
}
