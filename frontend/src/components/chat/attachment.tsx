"use client";

import { Download, FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useFormat } from "@/lib/format";
import type { ChatAttachment } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = { file: ChatAttachment; mine: boolean; pending?: boolean };

/** Вложение в пузыре сообщения: картинка открывается, документ скачивается. */
export function Attachment({ file, mine, pending }: Props) {
    return file.kind === "image" ? (
        <ImageAttachment file={file} pending={pending} />
    ) : (
        <FileAttachment file={file} mine={mine} pending={pending} />
    );
}

function ImageAttachment({
    file,
    pending,
}: {
    file: ChatAttachment;
    pending?: boolean;
}) {
    const t = useTranslations("messages");
    const f = useFormat();
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                disabled={pending}
                onClick={() => setOpen(true)}
                className="relative block w-full overflow-hidden rounded-xl transition-opacity hover:opacity-95 disabled:opacity-70"
            >
                {/* eslint-disable-next-line @next/next/no-img-element --
                    вложение отдаёт API по cookie владельца диалога:
                    оптимизатор Next такую картинку не заберёт. */}
                <img
                    src={file.thumb_url ?? file.url}
                    alt={file.name || t("imageAlt")}
                    width={file.width ?? undefined}
                    height={file.height ?? undefined}
                    className="max-h-72 w-full object-cover"
                />
                {pending && (
                    <span className="absolute inset-0 grid place-items-center bg-background/40">
                        <Spinner />
                    </span>
                )}
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="truncate pr-8 text-sm font-medium">
                            {file.name}
                        </DialogTitle>
                    </DialogHeader>
                    {/* eslint-disable-next-line @next/next/no-img-element -- см. выше */}
                    <img
                        src={file.url}
                        alt={file.name || t("imageAlt")}
                        className="max-h-[70dvh] w-full rounded-lg object-contain"
                    />
                    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span>{f.bytes(file.size)}</span>
                        <Button asChild size="sm" variant="outline">
                            <a href={file.url} download={file.name}>
                                <Download data-icon="inline-start" />
                                {t("download")}
                            </a>
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}

function FileAttachment({
    file,
    mine,
    pending,
}: {
    file: ChatAttachment;
    mine: boolean;
    pending?: boolean;
}) {
    const t = useTranslations("messages");
    const f = useFormat();

    return (
        <a
            href={pending ? undefined : file.url}
            download={file.name}
            aria-disabled={pending}
            className={cn(
                "flex max-w-64 items-center gap-3 rounded-xl px-1 py-1.5 transition-colors",
                mine ? "hover:bg-brand-foreground/10" : "hover:bg-foreground/5",
            )}
        >
            <span
                className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-lg [&_svg]:size-5",
                    mine ? "bg-brand-foreground/15" : "bg-background",
                )}
            >
                {pending ? <Spinner /> : <FileText />}
            </span>
            <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm">{file.name}</span>
                <span
                    className={cn(
                        "text-[11px]",
                        mine
                            ? "text-brand-foreground/70"
                            : "text-muted-foreground",
                    )}
                >
                    {pending ? t("sending") : f.bytes(file.size)}
                </span>
            </span>
        </a>
    );
}
