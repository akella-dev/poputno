"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Sparkline } from "@/components/admin/chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFormat } from "@/lib/format";
import type { Delta, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Карточка метрики: значение за неделю, динамика и форма ряда. */
export function StatCard({
    title,
    data,
    series,
}: {
    title: string;
    data: Delta;
    series?: number[];
}) {
    const t = useTranslations("admin.dashboard");
    const f = useFormat();
    const change =
        data.prev > 0
            ? Math.round(((data.value - data.prev) / data.prev) * 100)
            : null;

    return (
        <div className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-card p-4">
            <span className="text-xs text-muted-foreground">{title}</span>
            <span className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums">
                    {f.number(data.value)}
                </span>
                {change !== null && change !== 0 && (
                    <span
                        className={cn(
                            "text-xs font-medium",
                            change > 0 ? "text-success" : "text-destructive",
                        )}
                    >
                        {change > 0 ? "+" : ""}
                        {change}%
                    </span>
                )}
            </span>
            {series && <Sparkline values={series} />}
            <span className="mt-auto text-[11px] text-muted-foreground">
                {t("week")} · {t("total", { value: f.number(data.total) })}
            </span>
        </div>
    );
}

/** Блок с заголовком: из них собраны все страницы раздела. */
export function Panel({
    title,
    hint,
    action,
    children,
    className,
}: {
    title?: string;
    hint?: string;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <section
            className={cn(
                "flex min-w-0 flex-col gap-3 rounded-2xl border border-border/60 bg-card p-4",
                className,
            )}
        >
            {(title || action) && (
                <header className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-col">
                        {title && (
                            <h2 className="text-sm font-medium">{title}</h2>
                        )}
                        {hint && (
                            <p className="text-xs text-muted-foreground">
                                {hint}
                            </p>
                        )}
                    </div>
                    {action}
                </header>
            )}
            {children}
        </section>
    );
}

/** Таблица с прокруткой по горизонтали: на узком экране колонки не режем. */
export function Table({
    head,
    children,
}: {
    head: ReactNode[];
    children: ReactNode;
}) {
    return (
        <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-md border-collapse text-sm">
                <thead>
                    <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                        {head.map((cell, i) => (
                            <th key={i} className="py-2 pr-3 font-normal">
                                {cell}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </div>
    );
}

export function Row({
    children,
    onClick,
}: {
    children: ReactNode;
    onClick?: () => void;
}) {
    return (
        <tr
            onClick={onClick}
            className={cn(
                "border-b border-border/40 last:border-0",
                onClick && "cursor-pointer transition-colors hover:bg-muted/50",
            )}
        >
            {children}
        </tr>
    );
}

export function Cell({
    children,
    className,
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <td className={cn("py-2 pr-3 align-middle", className)}>{children}</td>
    );
}

/** Цвет уровня журнала: взгляд цепляется за красное раньше, чем читает. */
export function LevelDot({ level }: { level: number }) {
    return (
        <span
            className={cn(
                "inline-block size-2 shrink-0 rounded-full",
                level >= 500
                    ? "bg-destructive"
                    : level >= 400
                      ? "bg-destructive/70"
                      : level >= 300
                        ? "bg-warning"
                        : level >= 250
                          ? "bg-brand"
                          : "bg-muted-foreground/40",
            )}
        />
    );
}

export function RoleBadge({ role }: { role: Role }) {
    const t = useTranslations("admin.roles");
    if (role === "user") return null;

    return (
        <Badge variant={role === "admin" ? "default" : "secondary"}>
            {t(role)}
        </Badge>
    );
}

/**
 * Окно с основанием. Всё, что меняет чужие данные или показывает личное,
 * проходит через него: без причины действие не уходит, а причина попадает в
 * аудит.
 */
export function ReasonDialog({
    open,
    onOpenChange,
    title,
    hint,
    action,
    pending,
    onConfirm,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    hint: string;
    action: string;
    pending?: boolean;
    onConfirm: (reason: string) => void;
}) {
    const t = useTranslations("admin.user");
    const [reason, setReason] = useState("");

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next) setReason("");
                onOpenChange(next);
            }}
        >
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{hint}</DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="admin-reason">{t("reason")}</Label>
                    <Textarea
                        id="admin-reason"
                        value={reason}
                        rows={3}
                        placeholder={t("reasonPlaceholder")}
                        onChange={(e) => setReason(e.target.value)}
                    />
                </div>
                <DialogFooter>
                    <Button
                        variant="ghost"
                        onClick={() => onOpenChange(false)}
                        disabled={pending}
                    >
                        {t("cancel")}
                    </Button>
                    <Button
                        disabled={reason.trim().length < 5 || pending}
                        onClick={() => onConfirm(reason.trim())}
                    >
                        {action}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
