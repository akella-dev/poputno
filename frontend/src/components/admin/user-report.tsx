"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { useTranslations } from "next-intl";

import { Cell, Row, Table } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { useFormat } from "@/lib/format";
import type { BookingStatus, Dossier, TripStatus } from "@/lib/types";

/**
 * Справка по человеку: всё, что сервис о нём хранит, на одном листе — в том
 * числе «для передачи по запросу».
 *
 * Страница сразу пригодна к печати: `@media print` в globals.css убирает
 * шапку и навигацию и переводит цвета в бумажные, поэтому отдельной вёрстки
 * для PDF не нужно — печать в файл даёт готовый документ.
 */
export function UserReport({ id, reason }: { id: string; reason: string }) {
    const t = useTranslations("admin.user");
    const ts = useTranslations("status.trip");
    const tb = useTranslations("status.booking");
    const tq = useTranslations("myRequests.status");
    const f = useFormat();
    const errorText = useErrorText();

    const report = useQuery({
        queryKey: ["admin", "report", id, reason],
        queryFn: () =>
            api<Dossier>(`/admin/users/${id}/report`, { query: { reason } }),
        // Справку выдают по основанию: повторять запрос сам по себе не нужно —
        // каждый уход в аудит должен быть осознанным.
        staleTime: Infinity,
        retry: false,
    });

    if (report.isLoading) return <Skeleton className="h-96 rounded-2xl" />;
    if (report.error || !report.data) {
        return (
            <p className="m-auto text-sm text-muted-foreground">
                {errorText(report.error)}
            </p>
        );
    }

    const data = report.data;
    const user = data.user;

    return (
        <>
            <div className="flex flex-wrap items-center gap-2" data-print-hide>
                <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
                >
                    <Link href={`/admin/users/${id}`}>
                        <ArrowLeft data-icon="inline-start" />
                        {t("close")}
                    </Link>
                </Button>
                <Button
                    size="sm"
                    className="ml-auto"
                    onClick={() => window.print()}
                >
                    <Printer data-icon="inline-start" />
                    {t("print")}
                </Button>
            </div>

            <article className="flex flex-col gap-6 rounded-2xl border border-border/60 bg-card p-6 text-sm print:rounded-none print:border-0 print:p-0">
                <header className="flex flex-col gap-1 border-b border-border pb-4">
                    <h1 className="text-lg font-semibold">
                        {t("reportTitleFull")}
                    </h1>
                    <span className="text-muted-foreground">
                        {t("generated", { when: f.stamp(data.generated_at) })}
                    </span>
                    <span className="text-muted-foreground">
                        {t("issuedTo", {
                            name: data.issued_to.name,
                            email: data.issued_to.email,
                        })}
                    </span>
                    <span className="text-muted-foreground">
                        {t("reportReason", { reason: data.reason })}
                    </span>
                </header>

                <Section title={t("section.account")}>
                    <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
                        <Pair label="ID" value={user.id} mono />
                        <Pair label={t("email")} value={user.email} />
                        <Pair label={t("account")} value={user.name} />
                        <Pair label={t("phone")} value={user.phone ?? "—"} />
                        <Pair
                            label={t("birth")}
                            value={
                                user.birth_year ? String(user.birth_year) : "—"
                            }
                        />
                        <Pair
                            label={t("joined")}
                            value={f.stamp(user.created_at)}
                        />
                        <Pair
                            label={t("seen")}
                            value={
                                user.last_seen_at
                                    ? f.stamp(user.last_seen_at)
                                    : "—"
                            }
                        />
                        <Pair label={t("locale")} value={user.locale} />
                        <Pair
                            label={t("blockedLabel")}
                            value={
                                user.blocked_at
                                    ? `${f.stamp(user.blocked_at)} — ${user.blocked_reason ?? ""}`
                                    : "—"
                            }
                        />
                    </dl>
                </Section>

                <Section title={t("section.trips")} count={data.trips.length}>
                    <Rows
                        rows={data.trips}
                        columns={[
                            (r) => `${r.origin_label} → ${r.dest_label}`,
                            (r) => f.stamp(String(r.departure_at)),
                            (r) => ts(r.status as TripStatus),
                            (r) => String(r.price),
                        ]}
                    />
                </Section>

                <Section
                    title={t("section.bookings")}
                    count={data.bookings.length}
                >
                    <Rows
                        rows={data.bookings}
                        columns={[
                            (r) => `${r.origin_label} → ${r.dest_label}`,
                            (r) => f.stamp(String(r.departure_at)),
                            (r) => tb(r.status as BookingStatus),
                            (r) => String(r.driver_name),
                        ]}
                    />
                </Section>

                <Section
                    title={t("section.requests")}
                    count={data.requests.length}
                >
                    <Rows
                        rows={data.requests}
                        columns={[
                            (r) => `${r.origin_label} → ${r.dest_label}`,
                            (r) => f.stamp(String(r.window_start)),
                            (r) =>
                                tq(r.status as "open" | "closed" | "expired"),
                        ]}
                    />
                </Section>

                <Section title={t("section.cars")} count={data.cars.length}>
                    <Rows
                        rows={data.cars}
                        columns={[
                            (r) => `${r.brand} ${r.model}`,
                            (r) => String(r.color),
                            (r) => String(r.plate ?? "—"),
                            (r) => f.stamp(String(r.created_at)),
                        ]}
                    />
                </Section>

                <Section
                    title={t("section.reviews")}
                    count={data.reviews.length}
                >
                    <Rows
                        rows={data.reviews}
                        columns={[
                            (r) => f.stamp(String(r.created_at)),
                            (r) => String(r.author_name),
                            (r) => `${r.rating}/5`,
                            (r) => String(r.text ?? ""),
                        ]}
                    />
                </Section>

                <Section title={t("section.chats")} count={data.chats.length}>
                    <Table
                        head={[
                            t("chatColumns.route"),
                            t("chatColumns.messages"),
                            t("chatColumns.files"),
                            t("chatColumns.first"),
                            t("chatColumns.last"),
                        ]}
                    >
                        {data.chats.map((c, i) => (
                            <Row key={i}>
                                <Cell>
                                    {String(c.origin_label)} →{" "}
                                    {String(c.dest_label)}
                                </Cell>
                                <Cell>{String(c.messages)}</Cell>
                                <Cell>{String(c.files)}</Cell>
                                <Cell>{f.stamp(String(c.first_at))}</Cell>
                                <Cell>{f.stamp(String(c.last_at))}</Cell>
                            </Row>
                        ))}
                    </Table>
                </Section>

                <Section title={t("section.logins")} count={data.logins.length}>
                    <Table head={[t("chatColumns.first"), "", t("email")]}>
                        {data.logins.map((l, i) => (
                            <Row key={i}>
                                <Cell className="w-40 font-mono text-xs">
                                    {f.stamp(l.at)}
                                </Cell>
                                <Cell>{l.message}</Cell>
                                <Cell className="w-36 font-mono text-xs">
                                    {l.ip ?? "—"}
                                </Cell>
                            </Row>
                        ))}
                    </Table>
                </Section>

                <Section
                    title={t("section.addresses")}
                    count={data.addresses.length}
                >
                    <Table
                        head={[
                            t("addressColumns.ip"),
                            t("addressColumns.count"),
                            t("addressColumns.first"),
                            t("addressColumns.last"),
                        ]}
                    >
                        {data.addresses.map((a) => (
                            <Row key={a.ip}>
                                <Cell className="font-mono text-xs">
                                    {a.ip}
                                </Cell>
                                <Cell>{a.count}</Cell>
                                <Cell>{f.stamp(a.first_at)}</Cell>
                                <Cell>{f.stamp(a.last_at)}</Cell>
                            </Row>
                        ))}
                    </Table>
                </Section>

                <Section title={t("section.safety")} count={data.safety.length}>
                    <Rows
                        rows={data.safety}
                        columns={[
                            (r) => f.stamp(String(r.created_at)),
                            (r) => `${r.lat}, ${r.lon}`,
                        ]}
                    />
                </Section>
            </article>
        </>
    );
}

function Section({
    title,
    count,
    children,
}: {
    title: string;
    count?: number;
    children: React.ReactNode;
}) {
    const t = useTranslations("admin.user");
    return (
        <section className="flex break-inside-avoid flex-col gap-2">
            <h2 className="text-sm font-semibold">
                {title}
                {count !== undefined && (
                    <span className="ml-2 font-normal text-muted-foreground">
                        {count}
                    </span>
                )}
            </h2>
            {count === 0 ? (
                <p className="text-muted-foreground">{t("nothing")}</p>
            ) : (
                children
            )}
        </section>
    );
}

/** Простая таблица из произвольных строк ответа: колонки задаёт вызывающий. */
function Rows({
    rows,
    columns,
}: {
    rows: Record<string, unknown>[];
    columns: ((row: Record<string, unknown>) => string)[];
}) {
    return (
        <Table head={columns.map(() => "")}>
            {rows.map((row, i) => (
                <Row key={i}>
                    {columns.map((column, j) => (
                        <Cell key={j} className="text-xs">
                            {column(row)}
                        </Cell>
                    ))}
                </Row>
            ))}
        </Table>
    );
}

function Pair({
    label,
    value,
    mono,
}: {
    label: string;
    value: string;
    mono?: boolean;
}) {
    return (
        <div className="flex justify-between gap-4 border-b border-border/40 py-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={mono ? "font-mono text-xs" : undefined}>{value}</dd>
        </div>
    );
}
