"use client";

import { Home, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { ErrorScene } from "@/components/error-scene";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/**
 * Непредвиденная ошибка страницы. Шапка остаётся (граница ошибок — внутри
 * layout), `retry` перезапрашивает и перерисовывает сегмент. Код digest
 * совпадает с записью в логах сервера — по нему ошибку легко найти.
 */
export default function ErrorPage({
    error,
    retry,
}: {
    error: Error & { digest?: string };
    retry: () => void;
}) {
    const t = useTranslations("errorPage");

    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <ErrorScene
            code="500"
            variant="broken"
            title={t("title")}
            text={
                <>
                    {t("text")}
                    {error.digest && (
                        <span className="mt-2 block font-mono text-xs text-muted-foreground/70">
                            {t("code", { digest: error.digest })}
                        </span>
                    )}
                </>
            }
        >
            <Button size="lg" onClick={() => retry()}>
                <RotateCw data-icon="inline-start" />
                {t("retry")}
            </Button>
            <Button asChild size="lg" variant="outline">
                <Link href="/">
                    <Home data-icon="inline-start" />
                    {t("home")}
                </Link>
            </Button>
        </ErrorScene>
    );
}
