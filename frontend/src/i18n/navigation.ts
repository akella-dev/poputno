import { createNavigation } from "next-intl/navigation";

import { routing } from "./routing";

/**
 * Обёртки над `next/link` и `next/navigation`, знающие про язык: ссылка
 * `/trips/1` на английской странице ведёт на `/en/trips/1`. Внутри приложения
 * использовать только их.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } =
    createNavigation(routing);
