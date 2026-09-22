import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Знак: маршрут с точкой посадки «по пути». */
export function Logo({ className }: { className?: string }) {
    const t = useTranslations("brand");
    return (
        <Link
            href="/"
            className={cn(
                "group inline-flex items-center gap-2 font-semibold tracking-tight",
                className,
            )}
        >
            <span className="relative flex size-8 items-center justify-center rounded-xl bg-linear-to-br from-brand via-brand-3 to-brand-2 shadow-lg shadow-brand/20">
                <svg
                    viewBox="0 0 24 24"
                    className="size-5 text-brand-foreground"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                >
                    <path d="M4 18c3-8 7-3 9-8s3-5 7-6" />
                    <circle
                        cx="11.5"
                        cy="11.5"
                        r="2.2"
                        fill="currentColor"
                        stroke="none"
                    />
                </svg>
            </span>
            <span className="text-lg">
                {t("lead")}
                <span className="text-gradient">{t("accent")}</span>
            </span>
        </Link>
    );
}
