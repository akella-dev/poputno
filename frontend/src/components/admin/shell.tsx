"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    Activity,
    FileClock,
    LayoutDashboard,
    Lock,
    ScrollText,
    ShieldCheck,
    Users,
    Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { RoleBadge } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Link, usePathname } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import type { AdminSession, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Роль сотрудника из общего запроса сессии: её спрашивают разделы, чтобы не
 * показывать кнопки, которые API всё равно не пропустит.
 */
export function useAdminRole(): Role {
    const { data } = useQuery({
        queryKey: ["admin", "session"],
        queryFn: () => api<AdminSession>("/admin/session"),
    });

    return data?.staff ? data.role : "user";
}

const NAV = [
    { href: "/admin", key: "dashboard", icon: LayoutDashboard },
    { href: "/admin/logs", key: "logs", icon: ScrollText },
    { href: "/admin/audit", key: "audit", icon: FileClock },
    { href: "/admin/users", key: "users", icon: Users },
    { href: "/admin/content", key: "content", icon: Activity },
    { href: "/admin/system", key: "system", icon: Wrench },
] as const;

/**
 * Каркас админки: слева разделы, справа содержимое. До открытия замка
 * содержимого нет вовсе — вместо него окно ввода кода. Это не только
 * оформление: API отвечает 403 на всё, пока замок закрыт.
 */
export function AdminShell({
    initial,
    children,
}: {
    initial: AdminSession;
    children: ReactNode;
}) {
    const t = useTranslations("admin");
    const pathname = usePathname();
    const client = useQueryClient();

    const { data: session } = useQuery({
        queryKey: ["admin", "session"],
        queryFn: () => api<AdminSession>("/admin/session"),
        initialData: initial,
        // Замок закрывается сам: проверяем раз в минуту, чтобы не рисовать
        // страницу, которой сервер уже не отдаёт данные.
        refetchInterval: 60_000,
    });

    const lock = useMutation({
        mutationFn: () => api("/admin/session", { method: "DELETE" }),
        onSuccess: () => client.invalidateQueries({ queryKey: ["admin"] }),
    });

    if (!session.staff) {
        return (
            <Empty className="m-auto">
                <EmptyHeader>
                    <EmptyMedia variant="icon">
                        <ShieldCheck />
                    </EmptyMedia>
                    <EmptyTitle>{t("staffOnly")}</EmptyTitle>
                    <EmptyDescription>{t("staffOnlyHint")}</EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }

    // Аутентификатор обязателен, пока стенд не разрешил обратное; замок нужен
    // в любом случае — его открывает код или, если разрешено, кнопка «пропустить».
    if ((!session.totp && !session.can_skip) || !session.unlocked) {
        return <Gate needsSetup={!session.totp} canSkip={session.can_skip} />;
    }

    return (
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 lg:flex-row lg:gap-6">
            <aside
                className="flex shrink-0 flex-col gap-3 lg:w-52"
                data-print-hide
            >
                <div className="flex items-center gap-2">
                    <h1 className="text-lg font-semibold">{t("title")}</h1>
                    <RoleBadge role={session.role} />
                </div>
                <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col lg:overflow-visible">
                    {NAV.map(({ href, key, icon: Icon }) => {
                        const active =
                            href === "/admin"
                                ? pathname === "/admin"
                                : pathname.startsWith(href);
                        return (
                            <Link
                                key={href}
                                href={href}
                                className={cn(
                                    "flex items-center gap-2 rounded-xl px-3 py-2 text-sm whitespace-nowrap transition-colors [&_svg]:size-4 [&_svg]:text-muted-foreground",
                                    active
                                        ? "bg-muted font-medium"
                                        : "text-muted-foreground hover:text-foreground",
                                )}
                            >
                                <Icon />
                                {t(`nav.${key}`)}
                            </Link>
                        );
                    })}
                </nav>
                <div className="hidden flex-col gap-2 border-t border-border/60 pt-3 lg:flex">
                    <span className="text-xs text-muted-foreground">
                        {t("signedAs", { name: session.name })}
                    </span>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="justify-start text-muted-foreground"
                        onClick={() => lock.mutate()}
                        disabled={lock.isPending}
                    >
                        <Lock data-icon="inline-start" />
                        {t("lockNow")}
                    </Button>
                </div>
            </aside>
            <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
        </div>
    );
}

/** Замок: ввод кода, а для новичка — сначала подключение аутентификатора. */
function Gate({
    needsSetup,
    canSkip,
}: {
    needsSetup: boolean;
    /** Стенд разрешает обойтись без аутентификатора — покажем «Пропустить». */
    canSkip: boolean;
}) {
    const t = useTranslations("admin");
    const client = useQueryClient();
    const errorText = useErrorText();
    const [code, setCode] = useState("");
    const [password, setPassword] = useState("");
    const [secret, setSecret] = useState<string | null>(null);

    const done = () => {
        setCode("");
        void client.invalidateQueries({ queryKey: ["admin"] });
    };

    const start = useMutation({
        mutationFn: () =>
            api<{ secret: string; uri: string }>("/admin/2fa", {
                method: "POST",
                body: { password },
            }),
        onSuccess: (data) => setSecret(data.secret),
        onError: (e) => toast.error(errorText(e)),
    });

    const confirm = useMutation({
        mutationFn: () =>
            api("/admin/2fa/confirm", { method: "POST", body: { code } }),
        onSuccess: () => {
            toast.success(t("setupDone"));
            done();
        },
        onError: (e) => toast.error(errorText(e)),
    });

    const unlock = useMutation({
        mutationFn: () =>
            api("/admin/session", { method: "POST", body: { code } }),
        onSuccess: done,
        onError: (e) => toast.error(errorText(e)),
    });

    const skip = useMutation({
        mutationFn: () => api("/admin/2fa/skip", { method: "POST" }),
        onSuccess: done,
        onError: (e) => toast.error(errorText(e)),
    });

    const pending =
        start.isPending ||
        confirm.isPending ||
        unlock.isPending ||
        skip.isPending;

    return (
        <div className="m-auto flex w-full max-w-md flex-col gap-4 px-4 py-10">
            <div className="flex flex-col items-center gap-2 text-center">
                <span className="grid size-12 place-items-center rounded-2xl bg-brand/10 text-brand [&_svg]:size-6">
                    <ShieldCheck />
                </span>
                <h1 className="text-xl font-semibold">
                    {needsSetup ? t("setupTitle") : t("locked")}
                </h1>
                <p className="text-sm text-muted-foreground">
                    {needsSetup ? t("setupHint") : t("lockedHint")}
                </p>
            </div>

            {needsSetup && secret === null ? (
                <form
                    className="flex flex-col gap-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        start.mutate();
                    }}
                >
                    <Field>
                        <FieldLabel htmlFor="admin-password">
                            {t("setupPassword")}
                        </FieldLabel>
                        <Input
                            id="admin-password"
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </Field>
                    <Button
                        type="submit"
                        disabled={password.length < 8 || pending}
                    >
                        {t("setupStart")}
                    </Button>
                </form>
            ) : (
                <form
                    className="flex flex-col gap-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        (secret === null ? unlock : confirm).mutate();
                    }}
                >
                    {secret !== null && (
                        <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/40 p-3">
                            <span className="text-xs text-muted-foreground">
                                {t("setupKey")}
                            </span>
                            <code className="font-mono text-sm break-all select-all">
                                {secret.match(/.{1,4}/g)?.join(" ")}
                            </code>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="self-start"
                                onClick={() => {
                                    void navigator.clipboard.writeText(secret);
                                    toast.success(t("setupCopied"));
                                }}
                            >
                                {t("setupCopy")}
                            </Button>
                            <span className="text-xs text-muted-foreground">
                                {t("setupConfirm")}
                            </span>
                        </div>
                    )}
                    <Field>
                        <FieldLabel htmlFor="admin-code">
                            {t("code")}
                        </FieldLabel>
                        <Input
                            id="admin-code"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            autoFocus
                            className="text-center font-mono text-lg tracking-[0.4em]"
                            value={code}
                            onChange={(e) =>
                                setCode(
                                    e.target.value
                                        .replace(/\D/g, "")
                                        .slice(0, 6),
                                )
                            }
                        />
                    </Field>
                    <Button type="submit" disabled={code.length < 6 || pending}>
                        {t("open")}
                    </Button>
                </form>
            )}

            {needsSetup && canSkip && (
                <div className="flex flex-col items-center gap-1 border-t border-border/60 pt-4 text-center">
                    <Button
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        onClick={() => skip.mutate()}
                    >
                        {t("skip")}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                        {t("skipHint")}
                    </p>
                </div>
            )}
        </div>
    );
}
