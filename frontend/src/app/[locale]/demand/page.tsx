import { getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { DemandView } from "@/components/demand/demand-view";
import { JsonLd } from "@/components/json-ld";
import { pageMetadata } from "@/i18n/metadata";
import { asLocale, localizedPath, SITE_URL } from "@/i18n/seo";
import { dateKey } from "@/lib/format";
import { serverApi } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import type { Demand } from "@/lib/types";

export const generateMetadata = pageMetadata("demand", { path: "/demand" });

// Спрос меняется в течение дня, но не ежесекундно: ответ API держим в кэше
// 5 минут. Сама страница рендерится на запрос — заранее её собрал бы
// `next build`, а в Docker он идёт без API, и карта спроса вышла бы пустой.
const revalidate = 300;

const DAYS = "7";

export default async function DemandPage({
    params,
}: PageProps<"/[locale]/demand">) {
    await connection();
    const locale = asLocale((await params).locale);
    const date = dateKey();
    // Данные берём на сервере: список направлений должен быть в HTML — и для
    // первого экрана, и для поисковика, которому эта страница даёт ссылки на
    // все направления сразу.
    // Если API не ответил, страница всё равно откроется — данные догрузит
    // клиент.
    const data = await serverApi<Demand>("/demand", {
        auth: false,
        locale,
        query: { date, days: DAYS },
        revalidate,
    }).catch(() => ({ hexagons: [], flows: [], days: [] }) satisfies Demand);
    const t = await getTranslations({ locale, namespace: "demand" });

    return (
        <Prefetched data={[[["demand", date, DAYS], data]]}>
            <JsonLd
                data={{
                    "@context": "https://schema.org",
                    "@graph": [
                        {
                            "@type": "BreadcrumbList",
                            itemListElement: [
                                {
                                    "@type": "ListItem",
                                    position: 1,
                                    name: t("home"),
                                    item: SITE_URL + localizedPath("/", locale),
                                },
                                {
                                    "@type": "ListItem",
                                    position: 2,
                                    name: t("title"),
                                    item:
                                        SITE_URL +
                                        localizedPath("/demand", locale),
                                },
                            ],
                        },
                        {
                            "@type": "ItemList",
                            name: t("title"),
                            numberOfItems: data.flows.length,
                            itemListElement: data.flows
                                .slice(0, 25)
                                .map((flow, i) => ({
                                    "@type": "ListItem",
                                    position: i + 1,
                                    name: `${flow.from.name} — ${flow.to.name}`,
                                    url:
                                        SITE_URL +
                                        localizedPath(
                                            `/routes/${flow.from.slug}/${flow.to.slug}`,
                                            locale,
                                        ),
                                })),
                        },
                    ],
                }}
            />
            <DemandView initialDate={date} initialDays={DAYS} />
        </Prefetched>
    );
}
