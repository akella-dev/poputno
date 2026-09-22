"use client";

import { FileText, Paperclip, SendHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, type ClipboardEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

/** То же, что принимает API: картинку мы распаковываем, PDF — узнаём по сигнатуре. */
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const ACCEPT = TYPES.join(",");
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_MB = MAX_BYTES >> 20;

/** Отсев до загрузки: заведомо чужой формат или размер до сервера не едет. */
export function checkFiles(list: Iterable<File>): {
    files: File[];
    error: "badType" | "tooLarge" | null;
} {
    const files: File[] = [];
    let error: "badType" | "tooLarge" | null = null;
    for (const file of list) {
        if (!TYPES.includes(file.type)) error = "badType";
        else if (file.size > MAX_BYTES) error = "tooLarge";
        else files.push(file);
    }
    return { files, error };
}

type Props = {
    text: string;
    onText: (value: string) => void;
    files: File[];
    onFiles: (files: File[]) => void;
    onSubmit: () => void;
    onTyping: () => void;
    sending: boolean;
};

/** Поле ввода: текст, вложения (кнопка, вставка из буфера) и отправка. */
export function Composer({
    text,
    onText,
    files,
    onFiles,
    onSubmit,
    onTyping,
    sending,
}: Props) {
    const t = useTranslations("messages");
    const input = useRef<HTMLInputElement>(null);
    const area = useRef<HTMLTextAreaElement>(null);
    const empty = !text.trim() && files.length === 0;

    // Поле растёт до шести строк: длинное сообщение видно целиком.
    useEffect(() => {
        const el = area.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
    }, [text]);

    function add(list: FileList | null) {
        if (!list?.length) return;
        const { files: ok, error } = checkFiles(list);
        if (error) toastError(error);
        if (ok.length) onFiles([...files, ...ok]);
    }

    function toastError(error: "badType" | "tooLarge") {
        toast.error(
            error === "badType" ? t("badType") : t("tooLarge", { mb: MAX_MB }),
        );
    }

    // Скриншот из буфера — самый частый способ прислать фото с ноутбука.
    function paste(e: ClipboardEvent<HTMLTextAreaElement>) {
        const pasted = Array.from(e.clipboardData.files);
        if (pasted.length === 0) return;
        e.preventDefault();
        const { files: ok, error } = checkFiles(pasted);
        if (error) toastError(error);
        if (ok.length) onFiles([...files, ...ok]);
    }

    return (
        <form
            className="border-t border-border/60 p-3"
            onSubmit={(e) => {
                e.preventDefault();
                if (!empty && !sending) onSubmit();
            }}
        >
            {files.length > 0 && (
                <ul className="mb-2 flex flex-wrap gap-2">
                    {files.map((file, i) => (
                        <Preview
                            key={file.name + i}
                            file={file}
                            onRemove={() =>
                                onFiles(files.filter((_, j) => j !== i))
                            }
                        />
                    ))}
                </ul>
            )}
            <div className="flex items-end gap-2">
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground"
                    aria-label={t("attach")}
                    title={t("attachHint", { mb: MAX_MB })}
                    onClick={() => input.current?.click()}
                >
                    <Paperclip />
                </Button>
                <Textarea
                    ref={area}
                    rows={1}
                    value={text}
                    onChange={(e) => {
                        onText(e.target.value);
                        onTyping();
                    }}
                    onPaste={paste}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            if (!empty && !sending) onSubmit();
                        }
                    }}
                    placeholder={t("placeholder")}
                    className="max-h-36 min-h-10 resize-none"
                />
                <Button
                    type="submit"
                    size="icon"
                    disabled={empty || sending}
                    aria-label={t("send")}
                >
                    {sending ? <Spinner /> : <SendHorizontal />}
                </Button>
            </div>
            <input
                ref={input}
                type="file"
                multiple
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => {
                    add(e.target.files);
                    e.target.value = "";
                }}
            />
        </form>
    );
}

function Preview({ file, onRemove }: { file: File; onRemove: () => void }) {
    const t = useTranslations("messages");
    const url = useMemo(
        () =>
            file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
        [file],
    );
    useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

    return (
        <li className="relative flex items-center gap-2 rounded-lg border border-border/60 bg-muted/40 p-1 pr-7">
            {url ? (
                // eslint-disable-next-line @next/next/no-img-element -- файл ещё не загружен, адрес локальный
                <img
                    src={url}
                    alt={file.name}
                    className="size-10 rounded object-cover"
                />
            ) : (
                <span className="grid size-10 place-items-center rounded bg-background [&_svg]:size-4">
                    <FileText />
                </span>
            )}
            <span className="max-w-32 truncate text-xs">{file.name}</span>
            <button
                type="button"
                onClick={onRemove}
                aria-label={t("removeFile")}
                className="absolute top-1 right-1 rounded p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
                <X className="size-3.5" />
            </button>
        </li>
    );
}
