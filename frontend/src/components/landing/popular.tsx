import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { serverApi } from "@/lib/server/api";
import type { PopularDirection } from "@/lib/types";

/**
 * Популярные направления — серверный список: он есть в HTML сразу (и для
 * поисковика), а ссылки ведут на посадочные страницы направлений, связывая
 * главную с ними.
 */
export async function PopularDirections({
    heading = false,
}: {
    /** Со своим заголовком — там, где блок стоит сам по себе (пустой поиск). */
    heading?: boolean;
} = {}) {
    const t = await getTranslations("home");
    const { items } = await serverApi<{ items: PopularDirection[] }>(
        "/directions",
        { auth: false, revalidate: 300, query: { limit: 8 } },
    ).catch(() => ({ items: [] as PopularDirection[] }));

    if (items.length === 0) return null;

    return (
        <section className="flex flex-col gap-4">
            {heading && (
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="flex flex-col gap-1">
                        <h2 className="text-lg font-medium">
                            {t("popularTitle")}
                        </h2>
                        <p className="text-sm text-muted-foreground">
                            {t("popularLead")}
                        </p>
                    </div>
                    {/* Если своего направления в списке нет — карта спроса
                        показывает, откуда и куда едут прямо сейчас. */}
                    <Button asChild variant="outline" size="sm">
                        <Link href="/demand">{t("demandMap")}</Link>
                    </Button>
                </div>
            )}
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {items.map((d) => (
                    <li key={`${d.from.slug}-${d.to.slug}`}>
                        <Link
                            href={`/routes/${d.from.slug}/${d.to.slug}`}
                            className="group flex h-full flex-col gap-2 rounded-2xl border border-border/60 bg-card/50 p-4 transition-colors hover:border-brand/40 hover:bg-card"
                        >
                            <span className="flex items-center gap-2 font-medium">
                                {d.from.name}
                                <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                                {d.to.name}
                            </span>
                            <span className="text-xs text-muted-foreground">
                                {t("popularItem", {
                                    count: d.trips,
                                    price: `${d.price} ₽`,
                                })}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
