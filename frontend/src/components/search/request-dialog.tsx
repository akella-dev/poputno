"use client";

import { useMutation } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Link, usePathname } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { SearchQuery } from "@/lib/search-params";

/** «Сообщите, когда появится»: запрос попутки с окном времени. */
export function RequestDialog({
    query,
    trigger,
}: {
    query: SearchQuery;
    trigger?: React.ReactNode;
}) {
    const t = useTranslations("request");
    const f = useFormat();
    const errorText = useErrorText();
    const pathname = usePathname();
    const params = useSearchParams();
    const { data: me } = useMe();
    const [open, setOpen] = useState(false);
    const [fromHour, setFromHour] = useState(6);
    const [toHour, setToHour] = useState(22);

    const create = useMutation({
        mutationFn: () =>
            api("/me/requests", {
                method: "POST",
                body: {
                    from: query.from.point,
                    to: query.to.point,
                    from_label: query.from.label,
                    to_label: query.to.label,
                    from_radius: query.from.radius_m,
                    to_radius: query.to.radius_m,
                    date: query.date,
                    from_hour: fromHour,
                    to_hour: toHour,
                    seats: query.seats,
                },
            }),
        onSuccess: () => {
            setOpen(false);
            toast.success(t("saved"), { description: t("savedText") });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    const hours = Array.from({ length: 25 }, (_, h) => h);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                {trigger ?? (
                    <Button variant="outline">
                        <BellRing data-icon="inline-start" />
                        {t("trigger")}
                    </Button>
                )}
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t("title")}</DialogTitle>
                    <DialogDescription>
                        {t("description", {
                            from: query.from.label,
                            to: query.to.label,
                            day: f.relativeDay(`${query.date}T12:00:00+03:00`),
                        })}
                    </DialogDescription>
                </DialogHeader>
                {me ? (
                    <div className="grid grid-cols-2 gap-3">
                        <Field>
                            <FieldLabel>{t("notBefore")}</FieldLabel>
                            <NativeSelect
                                value={fromHour}
                                onChange={(e) =>
                                    setFromHour(Number(e.target.value))
                                }
                            >
                                {hours.slice(0, 24).map((h) => (
                                    <NativeSelectOption key={h} value={h}>
                                        {String(h).padStart(2, "0")}:00
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field>
                            <FieldLabel>{t("notAfter")}</FieldLabel>
                            <NativeSelect
                                value={toHour}
                                onChange={(e) =>
                                    setToHour(Number(e.target.value))
                                }
                            >
                                {hours.slice(1).map((h) => (
                                    <NativeSelectOption key={h} value={h}>
                                        {String(h).padStart(2, "0")}:00
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        </Field>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        {t("signInHint")}
                    </p>
                )}
                <DialogFooter>
                    {me ? (
                        <Button
                            onClick={() => create.mutate()}
                            disabled={create.isPending || toHour <= fromHour}
                        >
                            {create.isPending && (
                                <Spinner data-icon="inline-start" />
                            )}
                            {t("save")}
                        </Button>
                    ) : (
                        <Button asChild>
                            <Link
                                href={`/login?next=${encodeURIComponent(`${pathname}?${params.toString()}`)}`}
                            >
                                {t("signIn")}
                            </Link>
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
