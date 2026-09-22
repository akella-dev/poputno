import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Склейка Tailwind-классов с разрешением конфликтов (как в дизайн-системе akella). */
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}
