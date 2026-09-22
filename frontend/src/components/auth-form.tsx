"use client";

import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Logo } from "@/components/logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
    Field,
    FieldError,
    FieldGroup,
    FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiError, useErrorText } from "@/lib/api";
import { safeNext } from "@/lib/safe-next";
import { useSessionActions } from "@/lib/session";
import type { Me } from "@/lib/types";

/** Вход и регистрация: одна форма, разные поля и эндпоинт. */
export function AuthForm({ mode }: { mode: "login" | "register" }) {
    const t = useTranslations("auth");
    const errorText = useErrorText();
    const router = useRouter();
    const params = useSearchParams();
    const next = safeNext(params.get("next"));
    const { signedIn } = useSessionActions();
    const [form, setForm] = useState({ name: "", email: "", password: "" });

    const submit = useMutation({
        mutationFn: () =>
            api<{ user: Me }>(
                mode === "login" ? "/auth/login" : "/auth/register",
                {
                    method: "POST",
                    body:
                        mode === "login"
                            ? { email: form.email, password: form.password }
                            : form,
                },
            ),
        onSuccess: ({ user }) => {
            signedIn(user);
            router.push(next);
        },
    });
    const error = submit.error instanceof ApiError ? submit.error : null;
    const fields = error?.fields ?? {};

    function demo(email: string) {
        setForm({ name: "", email, password: "demo12345" });
    }

    return (
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
            <div className="flex flex-col items-center gap-3 text-center">
                <Logo />
                <h1 className="text-2xl font-semibold tracking-tight">
                    {mode === "login" ? t("loginTitle") : t("registerTitle")}
                </h1>
                <p className="text-sm text-muted-foreground">
                    {mode === "login" ? t("loginLead") : t("registerLead")}
                </p>
            </div>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    submit.mutate();
                }}
            >
                <FieldGroup>
                    {mode === "register" && (
                        <Field data-invalid={!!fields.name || undefined}>
                            <FieldLabel htmlFor="name">{t("name")}</FieldLabel>
                            <Input
                                id="name"
                                autoComplete="given-name"
                                value={form.name}
                                aria-invalid={!!fields.name}
                                onChange={(e) =>
                                    setForm({ ...form, name: e.target.value })
                                }
                            />
                            {fields.name && (
                                <FieldError>{fields.name}</FieldError>
                            )}
                        </Field>
                    )}
                    <Field data-invalid={!!fields.email || undefined}>
                        <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
                        <Input
                            id="email"
                            type="email"
                            autoComplete="email"
                            value={form.email}
                            aria-invalid={!!fields.email}
                            onChange={(e) =>
                                setForm({ ...form, email: e.target.value })
                            }
                        />
                        {fields.email && (
                            <FieldError>{fields.email}</FieldError>
                        )}
                    </Field>
                    <Field data-invalid={!!fields.password || undefined}>
                        <FieldLabel htmlFor="password">
                            {t("password")}
                        </FieldLabel>
                        <Input
                            id="password"
                            type="password"
                            autoComplete={
                                mode === "login"
                                    ? "current-password"
                                    : "new-password"
                            }
                            value={form.password}
                            aria-invalid={!!fields.password}
                            onChange={(e) =>
                                setForm({ ...form, password: e.target.value })
                            }
                        />
                        {fields.password && (
                            <FieldError>{fields.password}</FieldError>
                        )}
                    </Field>
                    {error && Object.keys(fields).length === 0 && (
                        <Alert variant="destructive">
                            <AlertDescription>
                                {errorText(error)}
                            </AlertDescription>
                        </Alert>
                    )}
                    <Button type="submit" size="lg" disabled={submit.isPending}>
                        {submit.isPending && (
                            <Spinner data-icon="inline-start" />
                        )}
                        {mode === "login" ? t("signIn") : t("signUp")}
                    </Button>
                </FieldGroup>
            </form>
            {mode === "login" ? (
                <>
                    <p className="text-center text-sm text-muted-foreground">
                        {t("noAccount")}{" "}
                        <Link
                            className="text-foreground underline-offset-4 hover:underline"
                            href={`/register?next=${encodeURIComponent(next)}`}
                        >
                            {t("signUp")}
                        </Link>
                    </p>
                    <div className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                        <p className="mb-2 text-center">{t("demo")}</p>
                        <div className="flex flex-wrap justify-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => demo("driver@poputno.local")}
                            >
                                {t("demoDriver")}
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => demo("passenger@poputno.local")}
                            >
                                {t("demoPassenger")}
                            </Button>
                            {/* Сотрудники — для показа админки; сам раздел
                                спросит код из аутентификатора. */}
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => demo("support@poputno.local")}
                            >
                                {t("demoSupport")}
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => demo("admin@poputno.local")}
                            >
                                {t("demoAdmin")}
                            </Button>
                        </div>
                    </div>
                </>
            ) : (
                <p className="text-center text-sm text-muted-foreground">
                    {t("haveAccount")}{" "}
                    <Link
                        className="text-foreground underline-offset-4 hover:underline"
                        href={`/login?next=${encodeURIComponent(next)}`}
                    >
                        {t("signIn")}
                    </Link>
                </p>
            )}
        </div>
    );
}
