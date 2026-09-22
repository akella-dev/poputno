"use client";

import { Check, CheckCheck, Clock3 } from "lucide-react";

import { Attachment } from "@/components/chat/attachment";
import { useFormat } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
    message: ChatMessage;
    mine: boolean;
    /** Подряд от того же автора: пузыри прижимаются друг к другу. */
    grouped: boolean;
    /** Последний в череде: только у него время и галочки. */
    tail: boolean;
};

export function MessageItem({ message, mine, grouped, tail }: Props) {
    const f = useFormat();
    const file = message.attachment;
    const text = message.body;

    return (
        <div
            className={cn(
                "flex animate-in flex-col duration-200 fade-in",
                mine ? "items-end" : "items-start",
                grouped ? "mt-0.5" : "mt-2",
            )}
        >
            <div
                className={cn(
                    "max-w-[85%] overflow-hidden rounded-2xl text-sm sm:max-w-[75%]",
                    // Пузырь с фото держит ширину картинки, но не шире колонки.
                    file?.kind === "image" && "w-64 max-w-full",
                    mine ? "bg-brand text-brand-foreground" : "bg-muted",
                    // Уголок «хвоста» — только у последнего пузыря череды.
                    tail && (mine ? "rounded-br-md" : "rounded-bl-md"),
                    file?.kind === "file" && "p-2",
                    message.pending && "opacity-80",
                )}
            >
                {file && (
                    <Attachment
                        file={file}
                        mine={mine}
                        pending={message.pending}
                    />
                )}
                {text && (
                    <p
                        className={cn(
                            "px-3 pt-2 break-words whitespace-pre-wrap",
                            // Низ пузыря закрывает строка времени — если она есть.
                            !tail && "pb-2",
                        )}
                    >
                        {text}
                    </p>
                )}
                {tail && (
                    <span
                        className={cn(
                            "flex items-center justify-end gap-1 px-3 pt-0.5 pb-1.5 text-[10px]",
                            mine
                                ? "text-brand-foreground/70"
                                : "text-muted-foreground",
                            !text && !file && "pt-1.5",
                        )}
                    >
                        {f.time(message.created_at)}
                        {mine &&
                            (message.pending ? (
                                <Clock3 className="size-3" />
                            ) : message.read ? (
                                <CheckCheck className="size-3" />
                            ) : (
                                <Check className="size-3" />
                            ))}
                    </span>
                )}
            </div>
        </div>
    );
}
