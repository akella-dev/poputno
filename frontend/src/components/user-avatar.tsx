"use client";

import Image from "next/image";
import { useState } from "react";

import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Аватар: фото, если человек его загрузил, иначе инициалы на градиенте из
 * палитры бренда. Оттенок выбирается по seed — у человека он один и тот же
 * везде. Инициалы лежат под фото: пока оно грузится или если не загрузилось,
 * круг не пустой.
 */
const GRADIENTS = [
    "from-brand to-brand-3",
    "from-brand-2 to-brand",
    "from-brand-3 to-brand-2",
    "from-chart-2 to-chart-4",
    "from-chart-1 to-chart-5",
    "from-brand to-chart-2",
];

const SIZE = {
    sm: "size-7 text-[11px]",
    md: "size-9 text-xs",
    lg: "size-12 text-sm",
    xl: "size-20 text-xl",
    "2xl": "size-28 text-3xl",
} as const;

export function UserAvatar({
    name,
    seed,
    src,
    size = "md",
    className,
}: {
    name: string;
    seed: string;
    src?: string | null;
    size?: keyof typeof SIZE;
    className?: string;
}) {
    const [failed, setFailed] = useState<string | null>(null);
    const index =
        [...seed].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
        GRADIENTS.length;
    const photo = src && failed !== src ? src : null;

    return (
        <span
            className={cn(
                "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-linear-to-br font-semibold text-brand-foreground select-none",
                GRADIENTS[index],
                SIZE[size],
                className,
            )}
            aria-hidden
        >
            {initials(name)}
            {photo && (
                // Файл уже подготовлен сервером (WebP 256×256) — оптимизатор
                // Next не нужен, отдаёт nginx с вечным кэшем.
                <Image
                    src={photo}
                    alt=""
                    fill
                    sizes="112px"
                    unoptimized
                    className="object-cover"
                    onError={() => setFailed(photo)}
                />
            )}
        </span>
    );
}
