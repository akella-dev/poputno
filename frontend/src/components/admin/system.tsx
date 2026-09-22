"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Cell, Panel, Row, Table } from "@/components/admin/parts";
import { useAdminRole } from "@/components/admin/shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { Fuel, SystemState } from "@/lib/types";
import { cn } from "@/lib/utils";

const LEVELS = [100, 200, 250, 300, 400, 500] as const;
/** Номер уровня Monolog → ключ перевода. */
const LEVEL_NAMES: Record<
    number,
    Parameters<ReturnType<typeof useTranslations<"admin.levels">>>[0]
> = {
    100: "debug",
    200: "info",
    250: "notice",
    300: "warning",
    400: "error",
    500: "critical",
};

/** Обслуживание: сервисы, журнал, настройки, топливо и объявление. */
export function SystemView() {
    const t = useTranslations("admin.system");
    const tl = useTranslations("admin.levels");
    const f = useFormat();
    const role = useAdminRole();
    const client = useQueryClient();
    const errorText = useErrorText();
    const isAdmin = role === "admin";

    const system = useQuery({
        queryKey: ["admin", "system"],
        queryFn: () => api<SystemState>("/admin/system"),
        refetchInterval: 30_000,
    });

    const save = useMutation({
        mutationFn: (body: { key: string; value: unknown }) =>
            api("/admin/system/settings", { method: "POST", body }),
        onSuccess: () => {
            toast.success(t("saved"));
            void client.invalidateQueries({ queryKey: ["admin", "system"] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    const prune = useMutation({
        mutationFn: () =>
            api<{ removed: number }>("/admin/system/prune", { method: "POST" }),
        onSuccess: (data) => {
            toast.success(t("pruned", { count: data.removed }));
            void client.invalidateQueries({ queryKey: ["admin", "system"] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    if (system.isLoading || !system.data) {
        return <Skeleton className="h-96 rounded-2xl" />;
    }
    const state = system.data;

    return (
        <>
            <Panel title={t("services")}>
                <div className="flex flex-wrap gap-2">
                    {state.services.map((service) => (
                        <div
                            key={service.name}
                            className={cn(
                                "flex min-w-56 flex-1 flex-col gap-0.5 rounded-xl border p-3",
                                service.ok
                                    ? "border-border/60"
                                    : "border-destructive/50 bg-destructive/5",
                            )}
                        >
                            <span className="flex items-center gap-2 text-sm font-medium">
                                <span
                                    className={cn(
                                        "size-2 rounded-full",
                                        service.ok
                                            ? "bg-success"
                                            : "bg-destructive",
                                    )}
                                />
                                {service.name}
                                <span className="ml-auto text-xs font-normal text-muted-foreground">
                                    {service.ok ? t("ok") : t("fail")}
                                </span>
                            </span>
                            <span className="text-xs break-words text-muted-foreground">
                                {service.detail}
                            </span>
                        </div>
                    ))}
                </div>
            </Panel>

            {/* Настройки — во всю ширину: колонок с ними две, а справа больше
                нечему стоять такой же высоты. */}
            <Panel title={t("settings")} hint={t("settingsHint")}>
                <div className="grid gap-x-8 sm:grid-cols-2">
                    <Setting
                        label={t("keys.logs_level")}
                        hint={t("hints.logs_level")}
                        disabled={!isAdmin}
                    >
                        <NativeSelect
                            className="min-w-36"
                            value={String(state.settings["logs.level"])}
                            disabled={!isAdmin || save.isPending}
                            onChange={(e) =>
                                save.mutate({
                                    key: "logs.level",
                                    value: Number(e.target.value),
                                })
                            }
                        >
                            {LEVELS.map((level) => (
                                <NativeSelectOption key={level} value={level}>
                                    {tl(LEVEL_NAMES[level])}
                                </NativeSelectOption>
                            ))}
                        </NativeSelect>
                    </Setting>

                    <Setting
                        label={t("keys.logs_retention_days")}
                        hint={t("hints.logs_retention_days")}
                        disabled={!isAdmin}
                    >
                        <NumberSetting
                            value={Number(
                                state.settings["logs.retention_days"],
                            )}
                            disabled={!isAdmin}
                            onSave={(value) =>
                                save.mutate({
                                    key: "logs.retention_days",
                                    value,
                                })
                            }
                        />
                    </Setting>

                    <Setting
                        label={t("keys.signup_enabled")}
                        hint={t("hints.signup_enabled")}
                        disabled={!isAdmin}
                    >
                        <Switch
                            checked={!!state.settings["signup.enabled"]}
                            disabled={!isAdmin}
                            onCheckedChange={(value) =>
                                save.mutate({
                                    key: "signup.enabled",
                                    value,
                                })
                            }
                        />
                    </Setting>

                    <Setting
                        label={t("keys.maintenance_enabled")}
                        hint={t("hints.maintenance_enabled")}
                        disabled={!isAdmin}
                    >
                        <Switch
                            checked={!!state.settings["maintenance.enabled"]}
                            disabled={!isAdmin}
                            onCheckedChange={(value) =>
                                save.mutate({
                                    key: "maintenance.enabled",
                                    value,
                                })
                            }
                        />
                    </Setting>

                    <TextSetting
                        className="pt-3 sm:col-span-2"
                        label={t("keys.maintenance_message")}
                        hint={t("hints.maintenance_message")}
                        value={String(
                            state.settings["maintenance.message"] ?? "",
                        )}
                        disabled={!isAdmin}
                        save={t("save")}
                        onSave={(value) =>
                            save.mutate({
                                key: "maintenance.message",
                                value,
                            })
                        }
                    />
                </div>
            </Panel>

            <div className="grid gap-4 lg:grid-cols-2">
                {/* Слева две короткие карточки, справа одна тянущаяся: колонки
                    заканчиваются на одной высоте. */}
                <div className="flex min-w-0 flex-col gap-4">
                    <Panel title={t("logs")}>
                        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                            <Pair
                                label={t("logsRows")}
                                value={f.number(state.logs.rows)}
                            />
                            <Pair
                                label={t("logsSize")}
                                value={state.logs.size}
                            />
                            <Pair
                                label={t("logsOldest")}
                                value={
                                    state.logs.oldest
                                        ? f.stamp(state.logs.oldest)
                                        : "—"
                                }
                            />
                            <Pair
                                label={t("logsErrors")}
                                value={f.number(state.logs.errors_day)}
                                alarm={state.logs.errors_day > 0}
                            />
                        </dl>
                        {isAdmin && (
                            <Button
                                variant="outline"
                                size="sm"
                                className="mt-auto self-start"
                                disabled={prune.isPending}
                                onClick={() => prune.mutate()}
                            >
                                <Trash2 data-icon="inline-start" />
                                {t("prune")}
                            </Button>
                        )}
                    </Panel>

                    <Panel
                        className="flex-1"
                        title={t("fuel")}
                        hint={t("fuelHint")}
                    >
                        <ul className="flex flex-1 flex-col justify-between gap-2">
                            {state.fuel.map((row) => (
                                <FuelRow
                                    key={row.fuel}
                                    fuel={row.fuel}
                                    price={row.price}
                                    updatedAt={row.updated_at}
                                    disabled={!isAdmin}
                                />
                            ))}
                        </ul>
                    </Panel>
                </div>

                <Broadcast disabled={!isAdmin} />
            </div>

            <Panel title={t("tables")}>
                <Table
                    head={[
                        t("tableColumns.name"),
                        t("tableColumns.rows"),
                        t("tableColumns.size"),
                    ]}
                >
                    {state.tables.map((table) => (
                        <Row key={table.name}>
                            <Cell className="font-mono text-xs">
                                {table.name}
                            </Cell>
                            <Cell className="w-32 tabular-nums">
                                {t("rowsApprox", {
                                    value: f.number(table.rows),
                                })}
                            </Cell>
                            <Cell className="w-24 tabular-nums">
                                {table.size}
                            </Cell>
                        </Row>
                    ))}
                </Table>
            </Panel>
        </>
    );
}

function FuelRow({
    fuel,
    price,
    updatedAt,
    disabled,
}: {
    fuel: Fuel;
    price: number;
    updatedAt: string;
    disabled: boolean;
}) {
    const t = useTranslations("admin.system");
    const f = useFormat();
    const client = useQueryClient();
    const errorText = useErrorText();
    const [value, setValue] = useState(String(price));

    const save = useMutation({
        mutationFn: () =>
            api("/admin/system/fuel", {
                method: "POST",
                body: { fuel, price: Number(value) },
            }),
        onSuccess: () => {
            toast.success(t("saved"));
            void client.invalidateQueries({ queryKey: ["admin", "system"] });
        },
        onError: (e) => toast.error(errorText(e)),
    });

    return (
        <li className="flex items-center gap-2">
            <span className="w-24 text-sm">{f.fuel(fuel)}</span>
            <Input
                value={value}
                inputMode="decimal"
                className="h-8 w-24"
                disabled={disabled}
                onChange={(e) => setValue(e.target.value)}
            />
            <span className="text-xs text-muted-foreground">
                {t("updated", { when: f.day(updatedAt) })}
            </span>
            {!disabled && Number(value) !== price && (
                <Button
                    size="sm"
                    className="ml-auto"
                    disabled={save.isPending}
                    onClick={() => save.mutate()}
                >
                    {t("save")}
                </Button>
            )}
        </li>
    );
}

function Broadcast({ disabled }: { disabled: boolean }) {
    const t = useTranslations("admin.system");
    const errorText = useErrorText();
    const [title, setTitle] = useState("");
    const [body, setBody] = useState("");
    const [link, setLink] = useState("");

    const send = useMutation({
        mutationFn: () =>
            api<{ recipients: number }>("/admin/system/broadcast", {
                method: "POST",
                body: { title, body, link: link || undefined },
            }),
        onSuccess: (data) => {
            toast.success(t("sent", { count: data.recipients }));
            setTitle("");
            setBody("");
            setLink("");
        },
        onError: (e) => toast.error(errorText(e)),
    });

    return (
        <Panel title={t("broadcast")} hint={t("broadcastHint")}>
            <Input
                value={title}
                placeholder={t("broadcastTitle")}
                disabled={disabled}
                onChange={(e) => setTitle(e.target.value)}
            />
            <Textarea
                rows={3}
                className="min-h-24 flex-1"
                value={body}
                placeholder={t("broadcastBody")}
                disabled={disabled}
                onChange={(e) => setBody(e.target.value)}
            />
            <Input
                value={link}
                placeholder={t("broadcastLink")}
                disabled={disabled}
                onChange={(e) => setLink(e.target.value)}
            />
            <Button
                className="self-start"
                disabled={
                    disabled ||
                    title.trim().length < 3 ||
                    body.trim().length < 3 ||
                    send.isPending
                }
                onClick={() => {
                    // Рассылку нельзя отозвать — лучше лишний вопрос.
                    if (window.confirm(t("confirmSend"))) send.mutate();
                }}
            >
                <Megaphone data-icon="inline-start" />
                {t("send")}
            </Button>
        </Panel>
    );
}

function Setting({
    label,
    hint,
    disabled,
    children,
}: {
    label: string;
    hint: string;
    disabled: boolean;
    children: React.ReactNode;
}) {
    const t = useTranslations("admin.system");
    return (
        <div className="flex items-start justify-between gap-4 border-b border-border/40 pb-3 last:border-0">
            <div className="flex min-w-0 flex-col">
                <Label className="text-sm">{label}</Label>
                <span className="text-xs text-muted-foreground">
                    {disabled ? t("adminOnly") : hint}
                </span>
            </div>
            {children}
        </div>
    );
}

function NumberSetting({
    value,
    disabled,
    onSave,
}: {
    value: number;
    disabled: boolean;
    onSave: (value: number) => void;
}) {
    const [draft, setDraft] = useState(String(value));
    return (
        <Input
            type="number"
            className="h-8 w-24"
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => Number(draft) !== value && onSave(Number(draft))}
        />
    );
}

function TextSetting({
    label,
    hint,
    value,
    disabled,
    save,
    onSave,
    className,
}: {
    label: string;
    hint: string;
    value: string;
    disabled: boolean;
    save: string;
    onSave: (value: string) => void;
    className?: string;
}) {
    const [draft, setDraft] = useState(value);
    return (
        <div className={cn("flex flex-col gap-1", className)}>
            <Label className="text-sm">{label}</Label>
            <span className="text-xs text-muted-foreground">{hint}</span>
            <div className="flex gap-2">
                <Input
                    value={draft}
                    disabled={disabled}
                    onChange={(e) => setDraft(e.target.value)}
                />
                {draft !== value && !disabled && (
                    <Button size="sm" onClick={() => onSave(draft)}>
                        {save}
                    </Button>
                )}
            </div>
        </div>
    );
}

function Pair({
    label,
    value,
    alarm,
}: {
    label: string;
    value: string;
    alarm?: boolean;
}) {
    return (
        <div className="flex flex-col">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn("font-medium", alarm && "text-destructive")}>
                {value}
            </dd>
        </div>
    );
}
