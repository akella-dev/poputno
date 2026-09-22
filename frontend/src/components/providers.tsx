"use client";

import {
    QueryClient,
    QueryClientProvider,
    useQueryClient,
} from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ThemeProvider } from "next-themes";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useRouter } from "@/i18n/navigation";
import { useMe } from "@/lib/session";
import { getSocket } from "@/lib/socket";
import type { Notification } from "@/lib/types";

export function Providers({ children }: { children: ReactNode }) {
    const [client] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: { retry: 1, refetchOnWindowFocus: false },
                },
            }),
    );

    return (
        <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem
            disableTransitionOnChange
            // Скрипт темы нужен только в HTML с сервера (до отрисовки, без
            // мигания). Если React рисует его в браузере заново (404 после
            // клиентского перехода), исполняемый <script> вызывает
            // предупреждение — там отдаём его «блоком данных», тему ставит сам
            // next-themes.
            scriptProps={{
                type:
                    typeof window === "undefined"
                        ? "text/javascript"
                        : "application/json",
            }}
        >
            <QueryClientProvider client={client}>
                <TooltipProvider delayDuration={150}>
                    <RealtimeBridge />
                    {children}
                    <Toaster position="bottom-right" />
                </TooltipProvider>
            </QueryClientProvider>
        </ThemeProvider>
    );
}

/**
 * Личные события из Socket.io: тост уведомления и обновление счётчиков.
 * Живёт на уровне приложения — уведомление догонит на любой странице.
 */
function RealtimeBridge() {
    const t = useTranslations("common");
    const { data: me } = useMe();
    const client = useQueryClient();
    const router = useRouter();

    useEffect(() => {
        if (!me) return;
        const socket = getSocket();
        const onNotification = (n: Notification) => {
            void client.invalidateQueries({ queryKey: ["notifications"] });
            toast(n.title, {
                description: n.body,
                action: n.link
                    ? { label: t("open"), onClick: () => router.push(n.link!) }
                    : undefined,
            });
        };
        const onMessage = () => {
            void client.invalidateQueries({ queryKey: ["notifications"] });
            void client.invalidateQueries({ queryKey: ["chats"] });
        };
        socket.on("notification", onNotification);
        socket.on("message", onMessage);
        return () => {
            socket.off("notification", onNotification);
            socket.off("message", onMessage);
        };
    }, [me, client, router, t]);

    return null;
}
