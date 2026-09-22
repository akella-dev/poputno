"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowRight, Radio, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";

import { Composer, MAX_MB, checkFiles } from "@/components/chat/composer";
import { MessageItem } from "@/components/chat/message-item";
import { useChat } from "@/components/chat/use-chat";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { downscale } from "@/lib/image";
import type { ChatMessage } from "@/lib/types";

/** Подряд идущие реплики одного автора внутри этого окна — одна череда. */
const GROUP_MS = 5 * 60_000;
/** Ниже этого расстояния до низа считаем, что человек читает последние сообщения. */
const NEAR_BOTTOM_PX = 120;
const QUICK = ["where", "time", "luggage"] as const;

type Props = {
    trip: string;
    passenger: string;
    myId: string;
    /** Сколько было непрочитано на момент открытия; null — список ещё грузится. */
    unread: number | null;
};

export function ThreadView({ trip, passenger, myId, unread }: Props) {
    const t = useTranslations("messages");
    const f = useFormat();
    const errorText = useErrorText();
    const client = useQueryClient();
    const chat = useChat(trip, passenger, myId);
    const [text, setText] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [dragging, setDragging] = useState(false);
    const [atBottom, setAtBottom] = useState(true);
    const scroller = useRef<HTMLDivElement>(null);
    const bottom = useRef<HTMLDivElement>(null);

    // Черту «новые сообщения» ставим один раз при открытии: сервер помечает
    // диалог прочитанным сразу, и по ответу её уже не восстановить. Ждём и
    // список диалогов — счётчик непрочитанного приходит оттуда.
    const [divider, setDivider] = useState<number | null>(null);
    const [placed, setPlaced] = useState(false);
    const messages = chat.data?.messages;
    if (!placed && messages && unread !== null) {
        setPlaced(true);
        setDivider(firstUnread(messages, unread, myId));
    }

    const count = messages?.length ?? 0;
    useEffect(() => {
        if (atBottom) bottom.current?.scrollIntoView({ block: "end" });
    }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

    // Диалог открыт и прочитан — счётчики в шапке и списке должны погаснуть.
    useEffect(() => {
        if (!messages) return;
        void client.invalidateQueries({ queryKey: ["chats"] });
        void client.invalidateQueries({ queryKey: ["notifications"] });
    }, [messages, client]);

    async function submit(body: string, attached: File[]) {
        const trimmed = body.trim();
        if (!trimmed && attached.length === 0) return;
        setText("");
        setFiles([]);
        try {
            if (attached.length === 0) {
                await chat.send({ text: trimmed });
                return;
            }
            // Подпись уходит с первым файлом, остальные — отдельными сообщениями.
            for (const [i, file] of attached.entries()) {
                await chat.send({
                    file: await prepare(file),
                    text: i === 0 && trimmed ? trimmed : undefined,
                });
            }
        } catch (e) {
            toast.error(errorText(e));
            setText(trimmed);
        }
    }

    function drop(e: DragEvent) {
        e.preventDefault();
        setDragging(false);
        const { files: ok, error } = checkFiles(e.dataTransfer.files);
        if (error)
            toast.error(
                error === "badType"
                    ? t("badType")
                    : t("tooLarge", { mb: MAX_MB }),
            );
        if (ok.length) setFiles((prev) => [...prev, ...ok]);
    }

    if (chat.isLoading) return <Skeleton className="m-4 h-64" />;
    if (chat.error || !chat.data)
        return (
            <p className="m-auto text-sm text-muted-foreground">
                {errorText(chat.error)}
            </p>
        );

    const { peer, trip: about } = chat.data;
    const live = about.status === "in_progress";

    return (
        <div
            className="relative flex min-h-0 flex-1 flex-col"
            onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
            }}
            onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node))
                    setDragging(false);
            }}
            onDrop={drop}
        >
            <div className="flex items-center gap-2 border-b border-border/60 p-3 sm:gap-3 sm:p-4">
                <Button
                    asChild
                    variant="ghost"
                    size="icon"
                    className="lg:hidden"
                    aria-label={t("back")}
                >
                    <Link href="/messages">
                        <ArrowLeft />
                    </Link>
                </Button>
                <UserAvatar
                    name={peer.name}
                    seed={peer.avatar_seed}
                    src={peer.avatar_url}
                />
                <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2">
                        <Link
                            href={`/users/${peer.id}`}
                            className="truncate text-sm font-medium hover:underline"
                        >
                            {peer.name}
                        </Link>
                        <Badge
                            variant="outline"
                            className="hidden sm:inline-flex"
                        >
                            {t(
                                `role.${about.role === "driver" ? "passenger" : "driver"}`,
                            )}
                        </Badge>
                    </span>
                    {chat.typing ? (
                        <span className="text-xs text-brand">
                            {t("typing")}
                        </span>
                    ) : (
                        <span className="truncate text-xs text-muted-foreground">
                            {about.origin} → {about.dest} ·{" "}
                            {f.relativeDay(about.departure_at)},{" "}
                            {f.time(about.departure_at)}
                        </span>
                    )}
                </div>
                {live && (
                    <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        aria-label={t("openLive")}
                    >
                        <Link href={`/live/${about.id}`}>
                            <Radio className="text-brand" />
                        </Link>
                    </Button>
                )}
                <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
                >
                    <Link href={`/trips/${about.id}`}>
                        <span className="hidden sm:inline">
                            {t("openTrip")}
                        </span>
                        <ArrowRight data-icon="inline-end" />
                    </Link>
                </Button>
            </div>

            {about.booking && (
                // Контекст под рукой: о какой брони речь, без перехода на поездку.
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/60 bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">
                        {t(`bookingStatus.${about.booking.status}`)}
                    </Badge>
                    <span>{f.seats(about.booking.seats)}</span>
                    <span className="truncate">
                        {t("pickup", { place: about.booking.pickup })}
                    </span>
                    <span className="ml-auto font-medium text-foreground">
                        {f.price(about.booking.price)}
                    </span>
                </div>
            )}

            <div
                ref={scroller}
                onScroll={(e) => {
                    const el = e.currentTarget;
                    setAtBottom(
                        el.scrollHeight - el.scrollTop - el.clientHeight <
                            NEAR_BOTTOM_PX,
                    );
                }}
                className="flex flex-1 flex-col overflow-y-auto p-4"
                aria-live="polite"
            >
                {chat.data.messages.length === 0 && (
                    <div className="m-auto flex max-w-sm flex-col items-center gap-3 text-center">
                        <p className="text-sm text-muted-foreground">
                            {t("first")}
                        </p>
                        {/* Готовые вопросы: первое сообщение написать труднее всего. */}
                        <div className="flex flex-wrap justify-center gap-2">
                            {QUICK.map((key) => (
                                <Button
                                    key={key}
                                    size="sm"
                                    variant="outline"
                                    disabled={chat.sending}
                                    onClick={() =>
                                        void submit(t(`quick.${key}`), [])
                                    }
                                >
                                    {t(`quick.${key}`)}
                                </Button>
                            ))}
                        </div>
                    </div>
                )}
                {/* Короткая переписка прижата к полю ввода, длинная — прокручивается. */}
                <div className="mt-auto flex flex-col">
                    {chat.data.messages.map((m, i) => {
                        const prev = chat.data.messages[i - 1];
                        const next = chat.data.messages[i + 1];
                        const day = f.relativeDay(m.created_at);
                        return (
                            <div key={m.id} className="flex flex-col">
                                {(!prev ||
                                    day !== f.relativeDay(prev.created_at)) && (
                                    <span className="my-2 self-center text-[11px] text-muted-foreground first-letter:uppercase">
                                        {day}
                                    </span>
                                )}
                                {divider === m.id && (
                                    <span className="my-2 flex items-center gap-2 text-[11px] text-brand">
                                        <span className="h-px flex-1 bg-brand/30" />
                                        {t("unreadLine")}
                                        <span className="h-px flex-1 bg-brand/30" />
                                    </span>
                                )}
                                <MessageItem
                                    message={m}
                                    mine={m.sender_id === myId}
                                    grouped={sameRun(prev, m)}
                                    tail={!sameRun(m, next)}
                                />
                            </div>
                        );
                    })}
                </div>
                <div ref={bottom} />
            </div>

            {!atBottom && (
                <Button
                    size="icon"
                    variant="outline"
                    aria-label={t("toBottom")}
                    className="absolute right-4 bottom-24 rounded-full shadow-lg"
                    onClick={() =>
                        bottom.current?.scrollIntoView({
                            block: "end",
                            behavior: "smooth",
                        })
                    }
                >
                    <ArrowDown />
                </Button>
            )}

            <Composer
                text={text}
                onText={setText}
                files={files}
                onFiles={setFiles}
                onSubmit={() => void submit(text, files)}
                onTyping={chat.touch}
                sending={chat.sending}
            />

            {dragging && (
                <div className="pointer-events-none absolute inset-0 z-10 m-3 grid place-items-center rounded-2xl border-2 border-dashed border-brand bg-background/85 text-sm font-medium text-brand">
                    <span className="flex items-center gap-2">
                        <Upload className="size-4" />
                        {t("drop")}
                    </span>
                </div>
            )}
        </div>
    );
}

/** Одна череда: тот же автор и не больше нескольких минут между репликами. */
function sameRun(a?: ChatMessage, b?: ChatMessage): boolean {
    if (!a || !b || a.sender_id !== b.sender_id) return false;
    return (
        Math.abs(
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        ) < GROUP_MS
    );
}

/** id первого из непрочитанных: отсчитываем нужное число чужих реплик с конца. */
function firstUnread(
    messages: ChatMessage[],
    unread: number,
    myId: string,
): number | null {
    if (unread <= 0) return null;
    let left = unread;
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].sender_id === myId) continue;
        if (--left === 0) return messages[i].id;
    }
    return null;
}

/** Фото перед отправкой уменьшаем в браузере: снимок с телефона — это мегабайты. */
async function prepare(file: File): Promise<File> {
    if (!file.type.startsWith("image/")) return file;
    const blob = await downscale(file, 1600);
    return blob instanceof File
        ? blob
        : new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.webp`, {
              type: "image/webp",
          });
}
