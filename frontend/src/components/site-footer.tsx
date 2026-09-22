import { useTranslations } from "next-intl";

import { Logo } from "@/components/logo";

export function SiteFooter() {
    const t = useTranslations("footer");
    return (
        <footer className="border-t border-border/60">
            <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                    <Logo className="text-foreground" />
                    <span>{t("tagline")}</span>
                </div>
                <p className="text-xs">
                    {t.rich("credits", {
                        osm: (chunks) => (
                            <a
                                className="underline-offset-4 hover:underline"
                                href="https://www.openstreetmap.org/copyright"
                                target="_blank"
                                rel="noreferrer"
                            >
                                {chunks}
                            </a>
                        ),
                    })}
                </p>
            </div>
        </footer>
    );
}
