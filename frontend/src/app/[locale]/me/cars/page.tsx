"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CarFront, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { CarDialog } from "@/components/car-dialog";
import { Button } from "@/components/ui/button";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Car } from "@/lib/types";

export default function MyCarsPage() {
    const t = useTranslations("myCars");
    const f = useFormat();
    const { data: me } = useMe();
    const client = useQueryClient();
    const { data, isLoading } = useQuery({
        queryKey: ["cars"],
        queryFn: () => api<{ items: Car[] }>("/me/cars"),
        enabled: !!me,
    });
    const remove = useMutation({
        mutationFn: (id: string) => api(`/me/cars/${id}`, { method: "DELETE" }),
        onSuccess: () => client.invalidateQueries({ queryKey: ["cars"] }),
    });

    return (
        <div className="flex flex-col gap-4">
            <div className="flex justify-end">
                <CarDialog
                    trigger={
                        <Button size="sm">
                            <Plus data-icon="inline-start" />
                            {t("add")}
                        </Button>
                    }
                />
            </div>
            {isLoading && <Skeleton className="h-20 rounded-2xl" />}
            {data?.items.length === 0 && (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <CarFront />
                        </EmptyMedia>
                        <EmptyTitle>{t("empty")}</EmptyTitle>
                        <EmptyDescription>{t("emptyText")}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                        <CarDialog trigger={<Button>{t("add")}</Button>} />
                    </EmptyContent>
                </Empty>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
                {data?.items.map((c) => (
                    <div
                        key={c.id}
                        className="flex items-center gap-4 rounded-2xl border border-border/60 bg-card/50 p-4"
                    >
                        <div className="flex size-11 items-center justify-center rounded-xl bg-brand/10 text-brand">
                            <CarFront className="size-5" />
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col">
                            <span className="font-medium">
                                {c.brand} {c.model}
                            </span>
                            <span className="text-xs text-muted-foreground">
                                {c.color}
                                {c.plate && ` · ${c.plate}`} ·{" "}
                                {t("spec", {
                                    fuel: f.fuel(c.fuel),
                                    consumption: c.consumption,
                                })}{" "}
                                · {f.seats(c.seats)}
                            </span>
                        </div>
                        <CarDialog
                            car={c}
                            trigger={
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={t("edit")}
                                >
                                    <Pencil />
                                </Button>
                            }
                        />
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("remove")}
                            onClick={() => remove.mutate(c.id)}
                        >
                            <Trash2 />
                        </Button>
                    </div>
                ))}
            </div>
        </div>
    );
}
