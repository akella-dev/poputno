"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, useErrorText } from "@/lib/api";
import { cn } from "@/lib/utils";

type Pending = {
    user: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
    };
    role: "driver" | "passenger";
    done: boolean;
};

/** Отзывы после завершённой поездки: водитель ↔ попутчики. */
export function ReviewPanel({ tripId }: { tripId: string }) {
    const t = useTranslations("review");
    const { data } = useQuery({
        queryKey: ["reviews", tripId],
        queryFn: () => api<{ items: Pending[] }>(`/trips/${tripId}/reviews`),
    });
    const items = data?.items ?? [];
    if (items.length === 0) return null;

    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-brand/30 bg-card/60 p-5">
            <span className="font-medium">{t("title")}</span>
            {items.map((p) => (
                <ReviewForm key={p.user.id} tripId={tripId} pending={p} />
            ))}
        </div>
    );
}

function ReviewForm({ tripId, pending }: { tripId: string; pending: Pending }) {
    const t = useTranslations("review");
    const errorText = useErrorText();
    const client = useQueryClient();
    const [rating, setRating] = useState(5);
    const [text, setText] = useState("");
    const send = useMutation({
        mutationFn: () =>
            api(`/trips/${tripId}/reviews`, {
                method: "POST",
                body: {
                    target_id: pending.user.id,
                    rating,
                    text: text || undefined,
                },
            }),
        onSuccess: () => {
            toast.success(t("thanks"));
            void client.invalidateQueries({ queryKey: ["reviews", tripId] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    return (
        <div className="flex flex-col gap-3 rounded-xl border border-border/60 p-4">
            <div className="flex items-center gap-2 text-sm">
                <UserAvatar
                    name={pending.user.name}
                    seed={pending.user.avatar_seed}
                    src={pending.user.avatar_url}
                    size="sm"
                />
                <span className="font-medium">{pending.user.name}</span>
                <span className="text-muted-foreground">
                    · {t(pending.role)}
                </span>
            </div>
            {pending.done ? (
                <p className="text-sm text-muted-foreground">{t("done")} ✓</p>
            ) : (
                <>
                    <div
                        className="flex gap-1"
                        role="radiogroup"
                        aria-label={t("rating")}
                    >
                        {[1, 2, 3, 4, 5].map((n) => (
                            <button
                                key={n}
                                type="button"
                                role="radio"
                                aria-checked={rating === n}
                                onClick={() => setRating(n)}
                                className="p-0.5"
                            >
                                <Star
                                    className={cn(
                                        "size-6 transition-colors",
                                        n <= rating
                                            ? "fill-brand text-brand"
                                            : "text-muted-foreground",
                                    )}
                                />
                            </button>
                        ))}
                    </div>
                    <Textarea
                        rows={2}
                        placeholder={t("placeholder")}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                    />
                    <Button
                        size="sm"
                        className="w-fit"
                        onClick={() => send.mutate()}
                        disabled={send.isPending}
                    >
                        {t("send")}
                    </Button>
                </>
            )}
        </div>
    );
}
