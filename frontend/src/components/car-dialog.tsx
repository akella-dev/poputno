"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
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
import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { Car, Fuel } from "@/lib/types";

type Draft = {
    brand: string;
    model: string;
    color: string;
    plate: string;
    fuel: Fuel;
    consumption: string;
    seats: string;
};

const FUELS: Fuel[] = ["ai92", "ai95", "diesel", "lpg", "electric"];

const EMPTY: Draft = {
    brand: "",
    model: "",
    color: "",
    plate: "",
    fuel: "ai95",
    consumption: "7.5",
    seats: "3",
};

/** Добавление или правка машины. Расход нужен для честной цены. */
export function CarDialog({
    car,
    trigger,
    onSaved,
}: {
    car?: Car;
    trigger: ReactNode;
    onSaved?: (car: Car) => void;
}) {
    const t = useTranslations("carDialog");
    const f = useFormat();
    const errorText = useErrorText();
    const client = useQueryClient();
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<Draft>(
        car
            ? {
                  ...car,
                  plate: car.plate ?? "",
                  consumption: String(car.consumption),
                  seats: String(car.seats),
              }
            : EMPTY,
    );
    const save = useMutation({
        mutationFn: () =>
            api<{ car: Car }>(car ? `/me/cars/${car.id}` : "/me/cars", {
                method: car ? "PATCH" : "POST",
                body: {
                    ...draft,
                    plate: draft.plate || null,
                    consumption: Number(draft.consumption.replace(",", ".")),
                    seats: Number(draft.seats),
                },
            }),
        onSuccess: ({ car: saved }) => {
            void client.invalidateQueries({ queryKey: ["cars"] });
            toast.success(t(car ? "updated" : "added"));
            setOpen(false);
            onSaved?.(saved);
        },
        onError: (e) =>
            !(e instanceof ApiError && e.status === 422) &&
            toast.error(errorText(e)),
    });
    const fields = save.error instanceof ApiError ? save.error.fields : {};
    const set =
        (key: keyof Draft) =>
        (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
            setDraft({ ...draft, [key]: e.target.value });

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>{trigger}</DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>
                        {t(car ? "editTitle" : "addTitle")}
                    </DialogTitle>
                    <DialogDescription>{t("description")}</DialogDescription>
                </DialogHeader>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        save.mutate();
                    }}
                >
                    <FieldGroup>
                        <div className="grid grid-cols-2 gap-3">
                            <Field data-invalid={!!fields.brand || undefined}>
                                <FieldLabel>{t("brand")}</FieldLabel>
                                <Input
                                    value={draft.brand}
                                    onChange={set("brand")}
                                    placeholder="Kia"
                                    aria-invalid={!!fields.brand}
                                />
                                {fields.brand && (
                                    <FieldError>{fields.brand}</FieldError>
                                )}
                            </Field>
                            <Field data-invalid={!!fields.model || undefined}>
                                <FieldLabel>{t("model")}</FieldLabel>
                                <Input
                                    value={draft.model}
                                    onChange={set("model")}
                                    placeholder="Rio"
                                    aria-invalid={!!fields.model}
                                />
                                {fields.model && (
                                    <FieldError>{fields.model}</FieldError>
                                )}
                            </Field>
                            <Field data-invalid={!!fields.color || undefined}>
                                <FieldLabel>{t("color")}</FieldLabel>
                                <Input
                                    value={draft.color}
                                    onChange={set("color")}
                                    placeholder={t("colorPlaceholder")}
                                    aria-invalid={!!fields.color}
                                />
                                {fields.color && (
                                    <FieldError>{fields.color}</FieldError>
                                )}
                            </Field>
                            <Field>
                                <FieldLabel>{t("plate")}</FieldLabel>
                                <Input
                                    value={draft.plate}
                                    onChange={set("plate")}
                                    placeholder="А123ВС77"
                                />
                            </Field>
                            <Field>
                                <FieldLabel>{t("fuel")}</FieldLabel>
                                <NativeSelect
                                    value={draft.fuel}
                                    onChange={set("fuel")}
                                >
                                    {FUELS.map((value) => (
                                        <NativeSelectOption
                                            key={value}
                                            value={value}
                                        >
                                            {f.fuel(value)}
                                        </NativeSelectOption>
                                    ))}
                                </NativeSelect>
                            </Field>
                            <Field
                                data-invalid={!!fields.consumption || undefined}
                            >
                                <FieldLabel>{t("consumption")}</FieldLabel>
                                <Input
                                    inputMode="decimal"
                                    value={draft.consumption}
                                    onChange={set("consumption")}
                                    aria-invalid={!!fields.consumption}
                                />
                                {fields.consumption ? (
                                    <FieldError>
                                        {fields.consumption}
                                    </FieldError>
                                ) : (
                                    <FieldDescription>
                                        {t(
                                            draft.fuel === "electric"
                                                ? "kwh"
                                                : "litres",
                                        )}
                                    </FieldDescription>
                                )}
                            </Field>
                        </div>
                        <Field>
                            <FieldLabel>{t("seats")}</FieldLabel>
                            <NativeSelect
                                value={draft.seats}
                                onChange={set("seats")}
                            >
                                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                                    <NativeSelectOption key={n} value={n}>
                                        {n}
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        </Field>
                    </FieldGroup>
                    <DialogFooter className="mt-6">
                        <Button type="submit" disabled={save.isPending}>
                            {save.isPending && (
                                <Spinner data-icon="inline-start" />
                            )}
                            {t("save")}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
