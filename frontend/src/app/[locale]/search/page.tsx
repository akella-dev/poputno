import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { SearchIntro } from "@/components/search/search-intro";
import type { SearchRole } from "@/components/search/search-role-switch";
import { SearchView } from "@/components/search/search-view";
import { SiteFooter } from "@/components/site-footer";
import { asLocale, seo } from "@/i18n/seo";

export async function generateMetadata({
    params,
    searchParams,
}: PageProps<"/[locale]/search">): Promise<Metadata> {
    const locale = asLocale((await params).locale);
    const t = await getTranslations({ locale, namespace: "pages" });
    const brand = await getTranslations({ locale, namespace: "brand" });
    const query = await searchParams;

    return seo({
        locale,
        title: t("search"),
        description: t("searchDescription"),
        path: "/search",
        // Выдача с параметрами — бесконечное число почти одинаковых адресов.
        // В индексе держим чистый /search и посадочные страницы направлений,
        // а по ссылкам выдачи поисковик пусть ходит.
        index: !query.from && !query.to,
        follow: true,
        siteName: brand("name"),
    });
}

export default async function SearchPage({
    searchParams,
}: PageProps<"/[locale]/search">) {
    // Роль — в адресе, поэтому её знает и сервер: пока маршрут не задан, под
    // формой стоит подсказка для нужной стороны — попутчику про поиск и цену,
    // водителю про крюк и порядок запросов.
    const role: SearchRole =
        (await searchParams).role === "driver" ? "driver" : "passenger";

    return (
        <Suspense>
            <SearchView
                hint={<SearchIntro role={role} />}
                footer={<SiteFooter />}
            />
        </Suspense>
    );
}
