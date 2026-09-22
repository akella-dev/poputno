import "./globals.css";

import Link from "next/link";

import { ErrorScene } from "@/components/error-scene";

// Сюда попадают только адреса мимо i18n (proxy их не трогает) — язык
// неизвестен, поэтому страница на двух языках и без шапки сайта.
export default function GlobalNotFound() {
    return (
        <html lang="ru">
            <body className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased">
                <ErrorScene
                    code="404"
                    variant="lost"
                    title={
                        <>
                            Такой страницы нет на карте
                            <span className="mt-1 block text-lg font-normal text-muted-foreground">
                                This page is not on the map
                            </span>
                        </>
                    }
                    text="Возможно, ссылка устарела. · The link may be outdated."
                >
                    <Link
                        href="/"
                        className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-[0.9375rem] font-medium text-primary-foreground hover:bg-primary/80"
                    >
                        Попутно · Poputno
                    </Link>
                </ErrorScene>
            </body>
        </html>
    );
}
