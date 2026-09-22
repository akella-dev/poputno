"use client";

import "./globals.css";

import { ErrorScene } from "@/components/error-scene";

/**
 * Ошибка в самом layout: нет ни шапки, ни провайдеров, ни переводов — поэтому
 * свои <html>/<body> и текст на двух языках. Тема — по системной настройке.
 */
export default function GlobalError({
    error,
    retry,
}: {
    error: Error & { digest?: string };
    retry: () => void;
}) {
    return (
        <html lang="ru">
            <head>
                <title>500 · Попутно</title>
                <script
                    // Та же тема, что у сайта: next-themes здесь нет, читаем его выбор сами.
                    dangerouslySetInnerHTML={{
                        __html: `try{var t=localStorage.getItem("theme");if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`,
                    }}
                />
            </head>
            <body className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased">
                <ErrorScene
                    code="500"
                    variant="broken"
                    title={
                        <>
                            Что-то сломалось в пути
                            <span className="mt-1 block text-lg font-normal text-muted-foreground">
                                Something broke along the way
                            </span>
                        </>
                    }
                    text={
                        <>
                            Мы уже знаем об ошибке. Попробуйте ещё раз через
                            минуту. · We already know about it. Please try again
                            in a minute.
                            {error.digest && (
                                <span className="mt-2 block font-mono text-xs text-muted-foreground/70">
                                    {error.digest}
                                </span>
                            )}
                        </>
                    }
                >
                    <button
                        type="button"
                        onClick={() => retry()}
                        className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-[0.9375rem] font-medium text-primary-foreground hover:bg-primary/80"
                    >
                        Попробовать ещё раз · Try again
                    </button>
                    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- роутер Next здесь может быть сломан, нужна полная загрузка */}
                    <a
                        href="/"
                        className="inline-flex h-11 items-center rounded-xl border border-border px-5 text-[0.9375rem] font-medium hover:bg-muted"
                    >
                        На главную · Home
                    </a>
                </ErrorScene>
            </body>
        </html>
    );
}
