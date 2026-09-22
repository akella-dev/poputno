"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { toast } from "sonner";

import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api, useErrorText } from "@/lib/api";
import { downscale } from "@/lib/image";
import type { Me } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Фото профиля: выбрать файл или убрать. Без фото остаются инициалы. */
export function AvatarPicker({ me }: { me: Me }) {
    const t = useTranslations("avatar");
    const errorText = useErrorText();
    const client = useQueryClient();
    const input = useRef<HTMLInputElement>(null);

    const save = useMutation({
        mutationFn: async (file: File | null) => {
            if (!file)
                return api<{ user: Me }>("/me/avatar", { method: "DELETE" });
            const body = new FormData();
            body.append("avatar", await downscale(file), "avatar.webp");
            return api<{ user: Me }>("/me/avatar", { method: "POST", body });
        },
        onSuccess: ({ user }) => {
            client.setQueryData(["me"], user);
            void client.invalidateQueries();
            toast.success(t(user.avatar_url ? "saved" : "removed"));
        },
        onError: (e) => toast.error(errorText(e)),
    });

    function choose(file: File | undefined) {
        if (!file) return;
        // Сразу отсекаем заведомо неподходящее — без похода на сервер.
        if (!TYPES.includes(file.type)) return toast.error(t("badType"));
        if (file.size > MAX_BYTES)
            return toast.error(t("tooLarge", { mb: MAX_BYTES >> 20 }));
        save.mutate(file);
    }

    return (
        <div className="flex items-center gap-4">
            <UserAvatar
                name={me.name}
                seed={me.avatar_seed}
                src={me.avatar_url}
                size="2xl"
            />
            <div className="flex flex-col items-start gap-2">
                <span className="text-sm font-medium">{t("title")}</span>
                <span className="text-xs text-muted-foreground">
                    {t("hint")}
                </span>
                <div className="flex flex-wrap gap-2">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={save.isPending}
                        onClick={() => input.current?.click()}
                    >
                        {save.isPending ? (
                            <Spinner data-icon="inline-start" />
                        ) : (
                            <Camera data-icon="inline-start" />
                        )}
                        {t(me.avatar_url ? "replace" : "upload")}
                    </Button>
                    {me.avatar_url && (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            disabled={save.isPending}
                            onClick={() => save.mutate(null)}
                        >
                            <Trash2 data-icon="inline-start" />
                            {t("remove")}
                        </Button>
                    )}
                </div>
                <input
                    ref={input}
                    type="file"
                    accept={TYPES.join(",")}
                    className="hidden"
                    onChange={(e) => {
                        choose(e.target.files?.[0]);
                        e.target.value = "";
                    }}
                />
            </div>
        </div>
    );
}
