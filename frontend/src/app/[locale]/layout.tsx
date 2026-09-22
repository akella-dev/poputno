import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/site-header";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/i18n/seo";
import "../globals.css";

const geistSans = Geist({
    variable: "--font-geist-sans",
    subsets: ["latin", "cyrillic"],
    display: "swap",
});
const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin", "cyrillic"],
    display: "swap",
});

export function generateStaticParams() {
    return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
    params,
}: LayoutProps<"/[locale]">): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({
        locale: hasLocale(routing.locales, locale)
            ? locale
            : routing.defaultLocale,
        namespace: "meta",
    });
    const brand = await getTranslations({
        locale: hasLocale(routing.locales, locale)
            ? locale
            : routing.defaultLocale,
        namespace: "brand",
    });

    return {
        // От него считаются абсолютные адреса canonical, hreflang и OG.
        metadataBase: new URL(SITE_URL),
        title: { default: t("title"), template: t("template") },
        description: t("description"),
        applicationName: brand("name"),
        // canonical и hreflang задаёт каждая страница: у разных страниц они разные.
    };
}

// Цвет панели браузера на телефоне — фон страницы в каждой теме.
export const viewport: Viewport = {
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#fcfcfe" },
        { media: "(prefers-color-scheme: dark)", color: "#13131a" },
    ],
    colorScheme: "light dark",
};

export default async function LocaleLayout({
    children,
    params,
}: LayoutProps<"/[locale]">) {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) notFound();
    setRequestLocale(locale);

    return (
        <html
            lang={locale}
            className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
            suppressHydrationWarning
        >
            <head>
                {/* Тайлы карты — с чужого домена: соединение открываем заранее. */}
                <link rel="preconnect" href="https://tiles.openfreemap.org" />
                <link rel="dns-prefetch" href="https://tiles.openfreemap.org" />
            </head>
            <body className="flex min-h-full flex-col bg-background text-foreground">
                <NextIntlClientProvider>
                    <Providers>
                        <SiteHeader />
                        <main className="flex flex-1 flex-col">{children}</main>
                    </Providers>
                </NextIntlClientProvider>
            </body>
        </html>
    );
}
