import type { QueryKey } from "@tanstack/react-query";

import { MessagesView } from "@/components/chat/messages-view";
import { pageMetadata } from "@/i18n/metadata";
import { serverApi } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import { requireMe } from "@/lib/server/session";
import type { Chat, ChatThread } from "@/lib/types";

export const generateMetadata = pageMetadata("messages", {
    path: "/messages",
    index: false,
});

export default async function MessagesPage({
    searchParams,
}: PageProps<"/[locale]/messages">) {
    const params = await searchParams;
    const trip = single(params.trip);
    const passenger = single(params.passenger);
    const query = new URLSearchParams(
        Object.entries(params).flatMap(([k, v]) =>
            typeof v === "string" ? [[k, v]] : [],
        ),
    ).toString();
    const me = await requireMe(`/messages${query ? `?${query}` : ""}`);

    // Список диалогов и сам диалог берём на сервере — страница открывается
    // сразу с перепиской, без скелетонов. Порядок важен: чтение диалога
    // гасит непрочитанные, а список должен успеть их показать.
    const threads = await serverApi<{ items: ChatThread[] }>("/chats").catch(
        () => ({ items: [] }),
    );
    const chat =
        trip && passenger
            ? await serverApi<Chat>(`/chats/${trip}/${passenger}`).catch(
                  () => null,
              )
            : null;

    return (
        <Prefetched
            data={[
                [["me"], me],
                [["chats"], threads],
                ...(chat
                    ? [[["chat", trip, passenger], chat] as [QueryKey, unknown]]
                    : []),
            ]}
        >
            <MessagesView trip={trip} passenger={passenger} myId={me.id} />
        </Prefetched>
    );
}

/** Адрес диалога — один trip и один passenger; повтор параметра игнорируем. */
function single(value: string | string[] | undefined): string | null {
    return typeof value === "string" ? value : null;
}
