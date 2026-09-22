import {
    CloudSnow,
    Coins,
    GitBranch,
    MapPinned,
    Radar,
    Radio,
    Route,
} from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { Faq } from "@/components/faq";
import { JsonLd } from "@/components/json-ld";
import { HeroStats } from "@/components/landing/hero-map";
import { AreaMap, HeroMap } from "@/components/map/lazy";
import { PopularDirections } from "@/components/landing/popular";
import { Safety } from "@/components/landing/safety";
import { UpcomingTrips } from "@/components/landing/upcoming";
import { SearchForm } from "@/components/search-form";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { asLocale, localizedPath, seo, SITE_URL } from "@/i18n/seo";
import { serverApi } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import type { Overview } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Вопросы о сервисе целиком: про поиск и бронь отвечает страница «Найти». */
const FAQ = [
    "price",
    "sharing",
    "regions",
    "account",
    "cancelled",
    "route",
] as const;

const FEATURES = [
    { key: "route", icon: Route },
    { key: "pickup", icon: MapPinned },
    { key: "price", icon: Coins },
    { key: "transfers", icon: GitBranch },
    { key: "demand", icon: Radar },
    { key: "live", icon: Radio },
    { key: "weather", icon: CloudSnow },
] as const;

export async function generateMetadata({
    params,
}: PageProps<"/[locale]">): Promise<Metadata> {
    const locale = asLocale((await params).locale);
    const meta = await getTranslations({ locale, namespace: "meta" });
    const brand = await getTranslations({ locale, namespace: "brand" });
    const base = seo({
        locale,
        title: meta("title"),
        description: meta("description"),
        path: "/",
        siteName: brand("name"),
    });

    // На главной заголовок — целиком, без шаблона «%s · Попутно» из layout.
    return { ...base, title: { absolute: meta("title") } };
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
    // Рендер — на запрос, а не заранее: `next build` в Docker идёт без API и
    // запёк бы главную без чисел. Ответ API всё равно в кэше на минуту.
    await connection();
    const locale = asLocale((await params).locale);
    const t = await getTranslations({ locale, namespace: "home" });
    const brand = await getTranslations({ locale, namespace: "brand" });
    const meta = await getTranslations({ locale, namespace: "meta" });
    // Сеть поездок для карты и счётчиков: тот же ответ, что запросил бы
    // браузер, — страница приходит уже с числами.
    const overview = await serverApi<Overview>("/overview", {
        auth: false,
        locale,
        revalidate: 60,
    }).catch(() => null);

    return (
        <>
            <JsonLd
                data={{
                    "@context": "https://schema.org",
                    "@graph": [
                        {
                            "@type": "WebSite",
                            name: brand("name"),
                            url: SITE_URL + localizedPath("/", locale),
                            inLanguage: locale,
                            description: meta("description"),
                        },
                        {
                            "@type": "Organization",
                            name: brand("name"),
                            url: SITE_URL,
                            logo: `${SITE_URL}/icon.svg`,
                        },
                    ],
                }}
            />
            <Prefetched data={overview ? [[["overview"], overview]] : []}>
                <section className="relative isolate overflow-hidden border-b border-border/60">
                    <HeroMap />
                    <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-background/40 via-background/30 to-background" />
                    <div className="pointer-events-none absolute inset-0 bg-linear-to-r from-background/90 via-background/40 to-transparent" />
                    <div className="relative mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-7xl flex-col justify-center gap-8 px-4 py-16">
                        <div className="flex max-w-2xl animate-reveal-in flex-col gap-5 [--reveal-y:12px]">
                            <span className="w-fit rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-xs text-brand">
                                {t("badge")}
                            </span>
                            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
                                {t.rich("title", {
                                    accent: (chunks) => (
                                        <span className="text-gradient">
                                            {chunks}
                                        </span>
                                    ),
                                })}
                            </h1>
                            <p className="max-w-xl text-lg text-pretty text-muted-foreground">
                                {t("lead")}
                            </p>
                            <HeroStats />
                        </div>
                        <SearchForm className="max-w-6xl" />
                    </div>
                </section>

                <section className="mx-auto w-full max-w-7xl px-4 pt-20 pb-20">
                    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                        <div className="flex flex-col gap-1">
                            <h2 className="text-2xl font-semibold tracking-tight">
                                {t("upcomingTitle")}
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                {t("upcomingLead")}
                            </p>
                        </div>
                        <Button asChild variant="outline">
                            <Link href="/search">{t("upcomingCta")}</Link>
                        </Button>
                    </div>
                    <UpcomingTrips />
                </section>

                <section className="mx-auto w-full max-w-7xl px-4 pb-20">
                    <div className="mb-10 flex max-w-2xl flex-col gap-3">
                        <h2 className="text-3xl font-semibold tracking-tight">
                            {t("featuresTitle")}
                        </h2>
                        <p className="text-muted-foreground">
                            {t("featuresLead")}
                        </p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {FEATURES.map(({ key, icon: Icon }, i) => (
                            <div
                                key={key}
                                className={cn(
                                    "group relative overflow-hidden rounded-2xl border border-border/60 bg-card/40 p-6 transition-colors hover:border-brand/40",
                                    i === 0 && "lg:col-span-2",
                                )}
                            >
                                <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand ring-1 ring-brand/20">
                                    <Icon className="size-5" />
                                </div>
                                <h3 className="mb-2 font-medium">
                                    {t(`features.${key}.title`)}
                                </h3>
                                <p className="text-sm text-muted-foreground">
                                    {t(`features.${key}.text`)}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>

                <section className="mx-auto w-full max-w-7xl px-4 pb-20">
                    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <h2 className="text-2xl font-semibold tracking-tight">
                                {t("popularTitle")}
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                {t("popularLead")}
                            </p>
                        </div>
                        <Button asChild variant="outline">
                            <Link href="/demand">{t("demandMap")}</Link>
                        </Button>
                    </div>
                    <PopularDirections />
                </section>

                <section className="mx-auto w-full max-w-7xl px-4 pb-20">
                    <div className="grid gap-6 rounded-3xl border border-border/60 bg-card/40 p-6 sm:p-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
                        <div className="flex flex-col gap-3">
                            <h2 className="text-2xl font-semibold tracking-tight">
                                {t("areaTitle")}
                            </h2>
                            <p className="text-muted-foreground">
                                {t("areaLead")}
                            </p>
                            <p className="text-sm text-muted-foreground">
                                {t("areaNext")}
                            </p>
                            <Button
                                asChild
                                variant="outline"
                                className="mt-1 w-fit"
                            >
                                <Link href="/demand">{t("areaCta")}</Link>
                            </Button>
                        </div>
                        {/* Карта повыше: регион вытянут с юга на север, в широкой рамке
                                вокруг него оставалось бы пол-Европы. */}
                        <div className="h-72 overflow-hidden rounded-2xl border border-border/60 sm:h-96 lg:h-[30rem]">
                            <AreaMap />
                        </div>
                    </div>
                </section>

                <section className="mx-auto w-full max-w-7xl px-4 pb-20">
                    <Safety />
                </section>

                <section className="mx-auto w-full max-w-7xl px-4 pb-20">
                    <Faq
                        large
                        title={t("faqTitle")}
                        items={FAQ.map((key) => ({
                            q: t(`faq.${key}.q`),
                            a: t(`faq.${key}.a`),
                        }))}
                    />
                </section>

                <section className="mx-auto w-full max-w-7xl px-4 pb-24">
                    <div className="relative overflow-hidden rounded-3xl border border-brand/20 bg-linear-to-br from-brand/15 via-card to-brand-2/10 p-6 sm:p-8 md:p-12">
                        <div className="max-w-xl">
                            <h2 className="mb-3 text-3xl font-semibold tracking-tight">
                                {t("driverTitle")}
                            </h2>
                            <p className="mb-6 text-muted-foreground">
                                {t("driverLead")}
                            </p>
                            <Button asChild size="lg">
                                <Link href="/offer">{t("driverCta")}</Link>
                            </Button>
                        </div>
                    </div>
                </section>
            </Prefetched>
            <SiteFooter />
        </>
    );
}
