"use client";

import { ArrowLeft, ArrowRight, CarFront, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRouter } from "@/i18n/navigation";
import type { Place } from "@/lib/types";
import { cn } from "@/lib/utils";

export type OfferRole = "driver" | "passenger";

/** Что уже набрано в форме: при смене роли это уезжает в адрес. */
export type OfferQuery = {
    from: Place | null;
    to: Place | null;
    date: string;
    seats?: number;
};

/** Шаг мастера: имя в шкале, содержимое и признак «можно дальше». */
export type OfferStep = {
    key: string;
    title: string;
    content: ReactNode;
    /** Пока false, «Дальше» не пускает, а подсказка говорит, чего не хватает. */
    done?: boolean;
    hint?: string;
};

function search(q: OfferQuery): string {
    const params = new URLSearchParams();
    for (const [key, place] of [
        ["from", q.from],
        ["to", q.to],
    ] as const) {
        if (!place) continue;
        params.set(key, `${place.point.lat},${place.point.lon}`);
        params.set(`${key}_label`, place.label);
        if (place.sublabel) params.set(`${key}_sub`, place.sublabel);
        params.set(`${key}_radius`, String(place.radius_m ?? 1200));
    }
    params.set("date", q.date);
    if (q.seats) params.set("seats", String(q.seats));
    return params.toString();
}

const ROLES = [
    { value: "driver", icon: CarFront },
    { value: "passenger", icon: UserRound },
] as const;

/**
 * Страница «Предложить» как мастер: один шаг — один экран, слева шаги, справа
 * карта. Раньше обе роли показывали все поля разом, и человек встречал длинный
 * свиток, где половина полей ещё ничего не значит: цена без маршрута, погода
 * без времени. Теперь следующий шаг открывается, когда предыдущий заполнен, а
 * вернуться назад можно и кнопкой, и щелчком по шкале.
 *
 * Роль — первый шаг, но живёт она по-прежнему в адресе: выбор уезжает в `?as=`,
 * поэтому ссылка с главной или из поиска открывает нужный сценарий сразу и
 * начинает с маршрута, а не с развилки.
 */
export function OfferWizard({
    role,
    chosen,
    query,
    title,
    steps,
    submit,
    map,
}: {
    role: OfferRole;
    /** Роль названа в адресе — выбор уже сделан, начинаем с маршрута. */
    chosen: boolean;
    query: OfferQuery;
    title: string;
    steps: OfferStep[];
    submit: {
        label: string;
        icon?: ReactNode;
        disabled?: boolean;
        pending?: boolean;
        run: () => void;
    };
    map: ReactNode;
}) {
    const t = useTranslations("offerWizard");
    const tr = useTranslations("offerRole");
    const router = useRouter();
    const [moving, setMoving] = useState<OfferRole | null>(null);
    const [pending, startTransition] = useTransition();
    const [step, setStep] = useState(chosen ? 1 : 0);
    // Направление перехода: шаг вперёд въезжает справа, назад — слева, чтобы
    // движение по мастеру читалось без чтения номера.
    const [back, setBack] = useState(false);

    function go(next: number) {
        setBack(next < step);
        setStep(next);
    }

    function choose(next: OfferRole) {
        // Своя роль — просто идём дальше; чужая — уходим в адрес вместе с уже
        // набранным маршрутом, и страница открывается сразу на шаге маршрута.
        if (next === role) return go(1);
        setMoving(next);
        const params = new URLSearchParams(search(query));
        params.set("as", next);
        startTransition(() => router.push(`/offer?${params.toString()}`));
    }

    const all: OfferStep[] = [
        {
            key: "role",
            title: t("role"),
            content: (
                <>
                    <p className="text-sm text-muted-foreground">
                        {t("roleLead")}
                    </p>
                    <div className="flex flex-col gap-3">
                        {ROLES.map(({ value, icon: Icon }) => (
                            <button
                                key={value}
                                type="button"
                                onClick={() => choose(value)}
                                aria-pressed={value === role}
                                className={cn(
                                    "flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors",
                                    value === role
                                        ? "border-brand/60 bg-brand/5 ring-2 ring-brand/20"
                                        : "border-border/60 hover:border-brand/30",
                                )}
                            >
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand ring-1 ring-brand/20">
                                    {pending && moving === value ? (
                                        <Spinner className="size-4" />
                                    ) : (
                                        <Icon className="size-4.5" />
                                    )}
                                </span>
                                <span className="flex flex-col gap-1">
                                    <span className="font-medium">
                                        {tr(value)}
                                    </span>
                                    <span className="text-sm text-muted-foreground">
                                        {tr(`${value}Hint`)}
                                    </span>
                                </span>
                            </button>
                        ))}
                    </div>
                    {/* Что впереди: шаги выбранной роли своими же названиями —
                        видно, сколько осталось, ещё до первого поля. */}
                    <div className="mt-2 flex flex-col gap-2 rounded-2xl border border-border/60 bg-card/40 p-4">
                        <p className="text-sm font-medium">{t("ahead")}</p>
                        <ol className="flex flex-col gap-1.5 text-sm text-muted-foreground">
                            {steps.map((s, i) => (
                                <li key={s.key} className="flex gap-2">
                                    <span className="text-brand tabular-nums">
                                        {i + 2}
                                    </span>
                                    {s.title}
                                </li>
                            ))}
                        </ol>
                    </div>
                </>
            ),
        },
        ...steps,
    ];
    const current = all[step];
    const ready = current.done ?? true;
    const last = step === all.length - 1;

    function onSubmit(e: React.FormEvent) {
        e.preventDefault();
        // Enter внутри шага ведёт дальше, а отправляет только с последнего:
        // иначе половина заполненной формы уехала бы на сервер.
        if (last) submit.run();
        else if (ready) go(step + 1);
    }

    return (
        <div className="grid flex-1 lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:flex-none lg:grid-cols-[minmax(0,32rem)_1fr] lg:grid-rows-[minmax(0,1fr)]">
            <form
                onSubmit={onSubmit}
                className="flex min-h-0 min-w-0 flex-col border-r border-border/60"
            >
                <header className="flex flex-col gap-3 p-4">
                    <h1 className="text-2xl font-semibold tracking-tight">
                        {step === 0 ? t("roleTitle") : title}
                    </h1>
                    <div className="flex flex-col gap-1.5">
                        <ol className="flex gap-1" aria-label={t("steps")}>
                            {all.map((s, i) => (
                                <li key={s.key} className="flex-1">
                                    {/* Назад — щелчком по шкале; вперёд только
                                        кнопкой, чтобы пустой шаг не перепрыгнуть. */}
                                    <button
                                        type="button"
                                        disabled={i > step}
                                        aria-current={
                                            i === step ? "step" : undefined
                                        }
                                        onClick={() => go(i)}
                                        className="flex h-4 w-full items-center"
                                    >
                                        <span
                                            className={cn(
                                                "h-1.5 w-full rounded-full transition-colors",
                                                i <= step
                                                    ? "bg-brand"
                                                    : "bg-muted",
                                                i < step && "opacity-60",
                                            )}
                                        />
                                        <span className="sr-only">
                                            {s.title}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ol>
                        <p className="text-xs text-muted-foreground">
                            {t("step", { n: step + 1, total: all.length })} ·{" "}
                            {current.title}
                        </p>
                    </div>
                </header>

                <div
                    key={current.key}
                    className={cn(
                        "flex min-h-0 flex-1 animate-in flex-col gap-4 overflow-y-auto px-4 pb-4 duration-300 fade-in",
                        back ? "slide-in-from-left-3" : "slide-in-from-right-3",
                    )}
                >
                    {step > 0 && (
                        <h2 className="font-medium">{current.title}</h2>
                    )}
                    {current.content}
                </div>

                <footer className="flex flex-col gap-2 border-t border-border/60 p-4">
                    {!ready && current.hint && (
                        <p className="text-xs text-muted-foreground">
                            {current.hint}
                        </p>
                    )}
                    <div className="flex gap-2">
                        {step > 0 && (
                            <Button
                                type="button"
                                size="lg"
                                variant="outline"
                                className="h-12"
                                onClick={() => go(step - 1)}
                            >
                                <ArrowLeft data-icon="inline-start" />
                                {t("back")}
                            </Button>
                        )}
                        {last ? (
                            <Button
                                type="submit"
                                size="lg"
                                className="h-12 flex-1"
                                disabled={submit.disabled || submit.pending}
                            >
                                {submit.pending ? (
                                    <Spinner data-icon="inline-start" />
                                ) : (
                                    submit.icon
                                )}
                                {submit.label}
                            </Button>
                        ) : (
                            <Button
                                type="submit"
                                size="lg"
                                className="h-12 flex-1"
                                disabled={!ready}
                            >
                                {t("next")}
                                <ArrowRight data-icon="inline-end" />
                            </Button>
                        )}
                    </div>
                </footer>
            </form>
            <div className="h-[40vh] lg:h-auto">{map}</div>
        </div>
    );
}
