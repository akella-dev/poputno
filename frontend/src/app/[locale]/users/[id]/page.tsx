import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";

import { ProfileView } from "@/components/profile-view";
import { SiteFooter } from "@/components/site-footer";
import { asLocale, seo } from "@/i18n/seo";
import { serverApiOrNull } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import type { PublicUser, Review } from "@/lib/types";

type Profile = { user: PublicUser; reviews: Review[] };

const getProfile = cache((id: string, locale: string) =>
    serverApiOrNull<Profile>(`/users/${id}`, {
        auth: false,
        locale,
        revalidate: 60,
    }),
);

export async function generateMetadata({
    params,
}: PageProps<"/[locale]/users/[id]">): Promise<Metadata> {
    const { locale: raw, id } = await params;
    const locale = asLocale(raw);
    const t = await getTranslations({ locale, namespace: "pages" });
    const brand = await getTranslations({ locale, namespace: "brand" });
    const data = await getProfile(id, locale);

    return seo({
        locale,
        title: data ? `${data.user.name} · ${t("profile")}` : t("profile"),
        // Страницы людей в индекс не отдаём: это персональные данные, а не
        // товар. Ссылки на поездки с них поисковик пройдёт.
        index: false,
        siteName: brand("name"),
    });
}

export default async function UserPage({
    params,
}: PageProps<"/[locale]/users/[id]">) {
    const { locale: raw, id } = await params;
    const data = await getProfile(id, asLocale(raw));
    if (!data) notFound();

    return (
        <Prefetched data={[[["user", id], data]]}>
            <ProfileView id={id} />
            <SiteFooter />
        </Prefetched>
    );
}
