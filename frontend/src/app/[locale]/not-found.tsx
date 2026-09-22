import { Home, Radar, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { ErrorScene } from "@/components/error-scene";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

// Ответ — с кодом 404: Next отдаёт его сам, поисковик не примет страницу за «пустую».
export default function NotFound() {
    const t = useTranslations("notFound");
    return (
        <ErrorScene
            code="404"
            variant="lost"
            title={t("title")}
            text={t("text")}
        >
            <Button asChild size="lg">
                <Link href="/search">
                    <Search data-icon="inline-start" />
                    {t("search")}
                </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
                <Link href="/">
                    <Home data-icon="inline-start" />
                    {t("home")}
                </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
                <Link href="/demand">
                    <Radar data-icon="inline-start" />
                    {t("demand")}
                </Link>
            </Button>
        </ErrorScene>
    );
}
