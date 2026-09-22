"use client";

import { useQuery } from "@tanstack/react-query";
import { MessagesSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { ThreadList } from "@/components/chat/thread-list";
import { ThreadView } from "@/components/chat/thread-view";
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import type { ChatThread } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
    /** Открытый диалог — из адреса: ссылка на переписку должна работать. */
    trip: string | null;
    passenger: string | null;
    myId: string;
};

/** Список диалогов слева, переписка справа; на узком экране — по очереди. */
export function MessagesView({ trip, passenger, myId }: Props) {
    const t = useTranslations("messages");
    const router = useRouter();

    const threads = useQuery({
        queryKey: ["chats"],
        queryFn: () => api<{ items: ChatThread[] }>("/chats"),
    });
    const items = threads.data?.items ?? [];
    const open = items.find(
        (th) => th.trip_id === trip && th.passenger_id === passenger,
    );

    // Без выбранного диалога на широком экране открываем последний.
    useEffect(() => {
        const first = threads.data?.items[0];
        if (
            !trip &&
            first &&
            window.matchMedia("(min-width: 1024px)").matches
        ) {
            router.replace(
                `/messages?trip=${first.trip_id}&passenger=${first.passenger_id}`,
            );
        }
    }, [threads.data, trip, router]);

    return (
        <div className="mx-auto grid w-full max-w-6xl flex-1 gap-0 lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:flex-none lg:grid-cols-[22rem_1fr] lg:grid-rows-[minmax(0,1fr)]">
            <aside
                className={cn(
                    "flex min-h-0 min-w-0 flex-col border-border/60 lg:border-x",
                    trip && "hidden lg:flex",
                )}
            >
                <ThreadList
                    items={items}
                    trip={trip}
                    passenger={passenger}
                    loading={threads.isLoading}
                />
            </aside>
            <section
                className={cn(
                    "flex min-h-0 min-w-0 flex-col lg:border-r lg:border-border/60",
                    !trip && "hidden lg:flex",
                )}
            >
                {trip && passenger ? (
                    <ThreadView
                        key={trip + passenger}
                        trip={trip}
                        passenger={passenger}
                        myId={myId}
                        unread={threads.isLoading ? null : (open?.unread ?? 0)}
                    />
                ) : (
                    <Empty className="m-auto">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <MessagesSquare />
                            </EmptyMedia>
                            <EmptyTitle>{t("pick")}</EmptyTitle>
                            <EmptyDescription>{t("pickText")}</EmptyDescription>
                        </EmptyHeader>
                    </Empty>
                )}
            </section>
        </div>
    );
}
