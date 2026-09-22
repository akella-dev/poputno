"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleDot, Flag, Send, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { DateInput } from "@/components/date-input";
import { OfferMap } from "@/components/map/lazy";
import { OfferWizard, type OfferStep } from "@/components/offer/offer-wizard";
import { PlaceInput } from "@/components/place-input";
import { SeatsInput } from "@/components/seats-input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
    NativeSelect,
    NativeSelectOption,
} from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Link, useRouter } from "@/i18n/navigation";
import { api, useErrorText } from "@/lib/api";
import { dateKey, useFormat } from "@/lib/format";
import { decode } from "@/lib/geo";
import {
    apiQuery,
    toSearchParams,
    type SearchQuery,
} from "@/lib/search-params";
import type { Match, Place, RideEstimate } from "@/lib/types";

const HOURS = Array.from({ length: 25 }, (_, h) => h);
/** Частые пожелания: водителю важно знать их до, а не в машине. */
const NOTES = ["luggage", "walk", "child", "pet"] as const;
const tomorrow = () => dateKey(new Date(Date.now() + 86_400_000));

/**
 * Запрос попутчика как полноценное предложение: маршрут, окно выезда и
 * пожелания водителю. Цену пассажир не назначает — он видит ориентир, который
 * считается из расхода и платных участков: место не торгуется.
 */
export function RequestForm({
    initial,
    chosen,
}: {
    initial?: Partial<SearchQuery>;
    /** Роль пришла из адреса: мастер начнётся с маршрута, а не с выбора. */
    chosen: boolean;
}) {
    const t = useTranslations("requestForm");
    const tr = useTranslations("request");
    const tf = useTranslations("searchForm");
    const f = useFormat();
    const errorText = useErrorText();
    const router = useRouter();
    const [from, setFrom] = useState<Place | null>(initial?.from ?? null);
    const [to, setTo] = useState<Place | null>(initial?.to ?? null);
    const [date, setDate] = useState(initial?.date ?? tomorrow());
    const [fromHour, setFromHour] = useState(8);
    const [toHour, setToHour] = useState(20);
    const [seats, setSeats] = useState(initial?.seats ?? 1);
    const [comment, setComment] = useState("");

    const estimate = useQuery({
        queryKey: ["request-estimate", from?.point, to?.point],
        queryFn: () =>
            api<{ estimate: RideEstimate | null }>("/requests/estimate", {
                query: {
                    from: `${from!.point.lat},${from!.point.lon}`,
                    to: `${to!.point.lat},${to!.point.lon}`,
                },
            }),
        enabled: !!from && !!to,
        staleTime: 30 * 60_000,
        retry: false,
    });

    // Если водители в этот день уже едут, ждать нечего: бронь быстрее запроса,
    // поэтому на шаге дня показываем находки поиска и уводим туда.
    const query: SearchQuery | null =
        from && to ? { from, to, date, seats } : null;
    const already = useQuery({
        queryKey: ["search", query && apiQuery(query)],
        queryFn: () =>
            api<{ items: Match[] }>("/search", {
                query: apiQuery(query!),
            }),
        enabled: !!query,
        staleTime: 60_000,
    });
    const found = already.data?.items.length ?? 0;

    const save = useMutation({
        mutationFn: () =>
            api<{ id: string }>("/me/requests", {
                method: "POST",
                body: {
                    from: from!.point,
                    to: to!.point,
                    from_label: from!.label,
                    to_label: to!.label,
                    from_radius: from!.radius_m ?? 1200,
                    to_radius: to!.radius_m ?? 1200,
                    date,
                    from_hour: fromHour,
                    to_hour: toHour,
                    seats,
                    comment: comment.trim() || undefined,
                },
            }),
        onSuccess: () => {
            toast.success(tr("saved"), { description: tr("savedText") });
            router.push("/me/requests");
        },
        onError: (e) => toast.error(errorText(e)),
    });

    const ready = !!from && !!to && toHour > fromHour;
    const guide = estimate.data?.estimate ?? null;
    const lines = useMemo(
        () => (guide ? [decode(guide.polyline)] : []),
        [guide],
    );

    const steps: OfferStep[] = [
        {
            key: "route",
            title: t("route"),
            done: !!from && !!to,
            hint: t("needRoute"),
            content: (
                <>
                    <p className="text-sm text-muted-foreground">{t("lead")}</p>
                    <PlaceInput
                        value={from}
                        onChange={setFrom}
                        placeholder={tf("from")}
                        icon={<CircleDot />}
                    />
                    <PlaceInput
                        value={to}
                        onChange={setTo}
                        placeholder={tf("to")}
                        icon={<Flag />}
                        near={from?.point}
                    />
                    {estimate.isFetching && (
                        <Skeleton className="h-12 rounded-xl" />
                    )}
                    {guide && (
                        <p className="text-sm text-muted-foreground">
                            {t("estimateText", {
                                distance: f.distance(guide.distance_m),
                                duration: f.duration(guide.duration_s),
                            })}
                        </p>
                    )}
                </>
            ),
        },
        {
            key: "when",
            title: t("when"),
            done: toHour > fromHour,
            hint: t("windowOrder"),
            content: (
                <>
                    <Field>
                        <FieldLabel>{t("day")}</FieldLabel>
                        <DateInput value={date} onChange={setDate} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field>
                            <FieldLabel>{t("notBefore")}</FieldLabel>
                            <NativeSelect
                                value={fromHour}
                                onChange={(e) =>
                                    setFromHour(Number(e.target.value))
                                }
                            >
                                {HOURS.slice(0, 24).map((h) => (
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
                                {HOURS.slice(1).map((h) => (
                                    <NativeSelectOption key={h} value={h}>
                                        {String(h).padStart(2, "0")}:00
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        </Field>
                    </div>
                    {query && found > 0 && (
                        <div className="flex flex-col gap-2 rounded-2xl border border-brand/25 bg-brand/5 p-4">
                            <p className="text-sm font-medium">
                                {t("alreadyTitle", { count: found })}
                            </p>
                            <p className="text-sm text-muted-foreground">
                                {t("alreadyText")}
                            </p>
                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="self-start"
                            >
                                <Link
                                    href={`/search?${toSearchParams(query).toString()}`}
                                >
                                    {t("alreadyCta")}
                                </Link>
                            </Button>
                        </div>
                    )}
                    {/* Окно шире — меньше крюк водителю, поэтому подсказка
                        стоит рядом с часами, а не в конце формы. */}
                    <p className="flex items-start gap-2 text-xs text-muted-foreground">
                        <Sparkles className="mt-0.5 size-3.5 shrink-0 text-brand" />
                        <span>
                            <span className="font-medium text-foreground">
                                {t("flexTitle")}
                            </span>{" "}
                            {t("flexText")}
                        </span>
                    </p>
                </>
            ),
        },
        {
            key: "seats",
            title: t("seatsAndNote"),
            content: (
                <>
                    <SeatsInput value={seats} onChange={setSeats} />
                    <Field>
                        <FieldLabel>{t("comment")}</FieldLabel>
                        <Textarea
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            maxLength={500}
                            rows={4}
                        />
                        <FieldDescription>{t("commentHint")}</FieldDescription>
                    </Field>
                    {/* Готовые фразы: писать с нуля лень, а водителю без них
                        придётся выяснять то же самое в переписке. */}
                    <div className="flex flex-wrap gap-2">
                        {NOTES.map((key) => {
                            const text = t(`notes.${key}`);
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() =>
                                        setComment((c) =>
                                            c.includes(text)
                                                ? c
                                                : c
                                                  ? `${c}, ${text}`
                                                  : text,
                                        )
                                    }
                                    className="rounded-full border border-border/60 px-3 py-1.5 text-xs transition-colors hover:border-brand/40 hover:bg-brand/5"
                                >
                                    {text}
                                </button>
                            );
                        })}
                    </div>
                </>
            ),
        },
        {
            key: "estimate",
            title: t("estimateTitle"),
            content: (
                <>
                    {guide ? (
                        <div className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-card/50 p-4">
                            <div className="flex items-end justify-between gap-3">
                                <span className="text-3xl font-semibold tabular-nums">
                                    {f.price(guide.price)}
                                </span>
                                <span className="text-sm text-muted-foreground">
                                    {t("estimateRange", {
                                        min: f.price(guide.price_min),
                                        max: f.price(guide.price_max),
                                    })}
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {t("estimateNote")}
                            </p>
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {t("estimateEmpty")}
                        </p>
                    )}
                    {/* Последний шаг повторяет набранное: дальше запрос уходит
                        водителям, и менять его придётся уже в «Моих запросах». */}
                    <dl className="flex flex-col gap-2 text-sm">
                        <div className="flex justify-between gap-3 border-b border-border/40 pb-2">
                            <dt className="text-muted-foreground">
                                {t("route")}
                            </dt>
                            <dd className="min-w-0 truncate text-right">
                                {from?.label} → {to?.label}
                            </dd>
                        </div>
                        <div className="flex justify-between gap-3 border-b border-border/40 pb-2">
                            <dt className="text-muted-foreground">
                                {t("when")}
                            </dt>
                            <dd className="text-right">
                                {f.day(`${date}T12:00:00`)},{" "}
                                {String(fromHour).padStart(2, "0")}:00 —{" "}
                                {String(toHour).padStart(2, "0")}:00
                            </dd>
                        </div>
                        <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">
                                {t("seatsAndNote")}
                            </dt>
                            <dd className="text-right">{f.seats(seats)}</dd>
                        </div>
                    </dl>
                </>
            ),
        },
    ];

    return (
        <OfferWizard
            role="passenger"
            chosen={chosen}
            query={{ from, to, date, seats }}
            title={t("title")}
            steps={steps}
            submit={{
                label: t("submit"),
                icon: <Send data-icon="inline-start" />,
                disabled: !ready,
                pending: save.isPending,
                run: () => save.mutate(),
            }}
            map={<OfferMap from={from} to={to} lines={lines} />}
        />
    );
}
