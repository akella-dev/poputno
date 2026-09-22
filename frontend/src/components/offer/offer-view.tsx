"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
    CarFront,
    CircleDot,
    Flag,
    Plus,
    Route as RouteIcon,
    UsersRound,
    Zap,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { CarDialog } from "@/components/car-dialog";
import { DateInput } from "@/components/date-input";
import { DepartureStrip } from "@/components/offer/departure-strip";
import { OfferMap } from "@/components/map/lazy";
import { OfferWizard, type OfferStep } from "@/components/offer/offer-wizard";
import { PlaceInput } from "@/components/place-input";
import { WeatherCard } from "@/components/weather-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useRouter } from "@/i18n/navigation";
import { api, ApiError, useErrorText } from "@/lib/api";
import { dateKey, useFormat } from "@/lib/format";
import { decode, lngLat } from "@/lib/geo";
import type { SearchQuery } from "@/lib/search-params";
import { useRequireMe } from "@/lib/session";
import type { Car, Me, Place, RoutePreview, Trip, Weather } from "@/lib/types";
import { cn } from "@/lib/utils";

const tomorrow = () => dateKey(new Date(Date.now() + 86_400_000));

export function OfferView({
    initial,
    me: serverMe,
    chosen,
}: {
    /** Маршрут и день из адреса: разбирает их страница, на сервере. */
    initial?: Partial<SearchQuery>;
    /** Пользователь, которого страница уже проверила на сервере. */
    me?: Me;
    /** Роль пришла из адреса: мастер начнётся с маршрута, а не с выбора. */
    chosen: boolean;
}) {
    const t = useTranslations("offer");
    const f = useFormat();
    const errorText = useErrorText();
    const loaded = useRequireMe();
    // Сессию проверил сервер, поэтому в разметке сразу форма, а не скелет:
    // клиентский запрос «кто я» её только подтверждает.
    const me = loaded === undefined ? serverMe : loaded;
    const router = useRouter();

    // Маршрут может прийти из адреса: из поиска попутчиков или карты спроса.
    const [from, setFrom] = useState<Place | null>(initial?.from ?? null);
    const [to, setTo] = useState<Place | null>(initial?.to ?? null);
    const [date, setDate] = useState(initial?.date ?? tomorrow());
    const [clock, setClock] = useState("09:00");
    const [chosenCarId, setCarId] = useState<string | null>(null);
    const [wantedSeats, setSeats] = useState(3);
    const [routeIndex, setRouteIndex] = useState(0);
    const [detourMin, setDetourMin] = useState(15);
    const [instant, setInstant] = useState(false);
    const [comment, setComment] = useState("");
    const [priceValue, setPriceValue] = useState<number | null>(null);

    const departureAt = `${date}T${clock}:00+03:00`;

    const cars = useQuery({
        queryKey: ["cars"],
        queryFn: () => api<{ items: Car[] }>("/me/cars"),
        enabled: !!me,
    });
    // Пока водитель не выбрал машину — первая из его списка; мест не больше, чем в ней.
    const carId = chosenCarId ?? cars.data?.items[0]?.id ?? null;
    const car = cars.data?.items.find((c) => c.id === carId) ?? null;
    const seats = car ? Math.min(wantedSeats, car.seats) : wantedSeats;

    // Маршрут и честная цена пересчитываются при смене точек, машины и числа мест.
    const preview = useQuery({
        queryKey: ["preview", from?.point, to?.point, carId, seats, date],
        queryFn: () =>
            api<{ routes: RoutePreview[] }>("/trips/preview", {
                method: "POST",
                body: {
                    origin: from!.point,
                    dest: to!.point,
                    car_id: carId ?? undefined,
                    seats,
                    departure_at: departureAt,
                },
            }),
        enabled: !!me && !!from && !!to,
        staleTime: 30 * 60_000,
        retry: false,
    });
    const routes = useMemo(() => preview.data?.routes ?? [], [preview.data]);
    const route = routes[Math.min(routeIndex, routes.length - 1)] as
        RoutePreview | undefined;
    const cap = route?.cost.seat_cap ?? 0;
    const effectivePrice = Math.min(
        priceValue ?? Math.round((cap * 0.9) / 10) * 10,
        cap,
    );

    const weather = useQuery({
        queryKey: ["weather-preview", route?.preview_id, departureAt],
        queryFn: () =>
            api<Weather>("/weather/preview", {
                method: "POST",
                body: {
                    preview_id: route!.preview_id,
                    departure_at: departureAt,
                },
            }),
        enabled: !!route,
        staleTime: 10 * 60_000,
    });

    const publish = useMutation({
        mutationFn: () =>
            api<{ trip: Trip }>("/trips", {
                method: "POST",
                body: {
                    preview_id: route!.preview_id,
                    car_id: carId,
                    origin_label: from!.label,
                    dest_label: to!.label,
                    departure_at: departureAt,
                    seats,
                    price: effectivePrice,
                    max_detour_min: detourMin,
                    instant_booking: instant,
                    comment: comment || undefined,
                },
            }),
        onSuccess: ({ trip }) => {
            toast.success(t("published"), { description: t("publishedText") });
            router.push(`/trips/${trip.id}`);
        },
        onError: (e) => toast.error(errorText(e)),
    });
    const fieldErrors =
        publish.error instanceof ApiError ? publish.error.fields : {};

    const lines = useMemo(
        () => routes.map((r) => decode(r.polyline)),
        [routes],
    );
    const risky = useMemo<GeoJSON.FeatureCollection>(
        () => ({
            type: "FeatureCollection",
            features: weather.data?.available
                ? weather.data.points
                      .filter((p) => p.risks.length)
                      .map((p) => ({
                          type: "Feature",
                          properties: {
                              level: Math.max(...p.risks.map((r) => r.level)),
                          },
                          geometry: {
                              type: "Point",
                              coordinates: lngLat(p.point),
                          },
                      }))
                : [],
        }),
        [weather.data],
    );

    if (me === undefined) return <Skeleton className="m-4 h-96 rounded-2xl" />;

    const departures = weather.data?.available ? weather.data.departures : null;

    const steps: OfferStep[] = [
        {
            key: "route",
            title: t("route"),
            done: !!route,
            hint: t("needRoute"),
            content: (
                <>
                    <p className="text-sm text-muted-foreground">{t("lead")}</p>
                    <PlaceInput
                        value={from}
                        onChange={setFrom}
                        placeholder={t("from")}
                        icon={<CircleDot />}
                    />
                    <PlaceInput
                        value={to}
                        onChange={setTo}
                        placeholder={t("to")}
                        icon={<Flag />}
                        near={from?.point}
                    />
                    {preview.isFetching && (
                        <Skeleton className="h-20 rounded-xl" />
                    )}
                    {preview.error && (
                        <p className="text-sm text-destructive">
                            {errorText(preview.error)}
                        </p>
                    )}
                    {!preview.isFetching &&
                        routes.map((r, i) => (
                            <button
                                key={r.preview_id}
                                type="button"
                                onClick={() => setRouteIndex(i)}
                                className={cn(
                                    "flex flex-col gap-2 rounded-xl border p-3 text-left transition-colors",
                                    i === routeIndex
                                        ? "border-brand/60 bg-brand/5 ring-2 ring-brand/20"
                                        : "border-border/60 hover:border-brand/30",
                                )}
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <span className="flex items-center gap-2 text-sm font-medium">
                                        <RouteIcon className="size-4 text-brand" />
                                        {i === 0
                                            ? t("fastest")
                                            : t("option", { n: i + 1 })}{" "}
                                        · {f.duration(r.duration_s)} ·{" "}
                                        {f.distance(r.distance_m)}
                                    </span>
                                    <span className="text-sm tabular-nums">
                                        {t("upTo", {
                                            price: f.price(r.cost.seat_cap),
                                        })}
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    <Badge variant="outline">
                                        {r.toll_m > 0
                                            ? t("toll", {
                                                  distance: f.distance(
                                                      r.toll_m,
                                                  ),
                                                  price: f.price(
                                                      r.cost.toll_rub,
                                                  ),
                                              })
                                            : t("noToll")}
                                    </Badge>
                                    <Badge variant="outline">
                                        {t("fuel", {
                                            price: f.price(r.cost.fuel_rub),
                                        })}
                                    </Badge>
                                    {r.demand > 0 && (
                                        <Badge className="gap-1">
                                            <UsersRound className="size-3" />
                                            {t("demand", { count: r.demand })}
                                        </Badge>
                                    )}
                                </div>
                            </button>
                        ))}
                </>
            ),
        },
        {
            key: "when",
            title: t("when"),
            content: (
                <>
                    <div className="grid grid-cols-2 gap-2">
                        <DateInput value={date} onChange={setDate} />
                        <Input
                            type="time"
                            value={clock}
                            onChange={(e) => setClock(e.target.value)}
                            className="h-12 rounded-xl"
                            aria-label={t("time")}
                        />
                    </div>
                    {(weather.isLoading || weather.data) && (
                        <WeatherCard
                            data={weather.data}
                            loading={weather.isLoading}
                            footer={
                                departures && (
                                    <DepartureStrip
                                        options={departures.options}
                                        best={departures.best}
                                        value={clock}
                                        onPick={(iso) => {
                                            setDate(dateKey(new Date(iso)));
                                            setClock(f.time(iso));
                                        }}
                                    />
                                )
                            }
                        />
                    )}
                </>
            ),
        },
        {
            key: "car",
            title: t("carAndSeats"),
            done: !!car,
            hint: t("needCar"),
            content: (
                <>
                    {cars.data?.items.length ? (
                        <div className="flex flex-wrap gap-2">
                            {cars.data.items.map((c) => (
                                <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => setCarId(c.id)}
                                    className={cn(
                                        "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors",
                                        c.id === carId
                                            ? "border-brand/60 bg-brand/5"
                                            : "border-border/60 hover:border-brand/30",
                                    )}
                                >
                                    <CarFront className="size-4 text-brand" />
                                    <span>
                                        {c.brand} {c.model}
                                        <span className="block text-xs text-muted-foreground">
                                            {t("carSpec", {
                                                fuel: f.fuel(c.fuel),
                                                consumption: c.consumption,
                                            })}
                                        </span>
                                    </span>
                                </button>
                            ))}
                            <CarDialog
                                trigger={
                                    <Button variant="ghost" size="sm">
                                        <Plus data-icon="inline-start" />
                                        {t("car")}
                                    </Button>
                                }
                                onSaved={(c) => setCarId(c.id)}
                            />
                        </div>
                    ) : (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border p-3 text-sm">
                            <span className="text-muted-foreground">
                                {t("addCarHint")}
                            </span>
                            <CarDialog
                                trigger={
                                    <Button size="sm">
                                        <Plus data-icon="inline-start" />
                                        {t("add")}
                                    </Button>
                                }
                                onSaved={(c) => setCarId(c.id)}
                            />
                        </div>
                    )}
                    <Field>
                        <FieldLabel>{t("seats", { seats })}</FieldLabel>
                        <Slider
                            min={1}
                            max={car?.seats ?? 4}
                            step={1}
                            value={[seats]}
                            onValueChange={([v]) => setSeats(v)}
                        />
                    </Field>
                    <Field>
                        <FieldLabel>
                            {t("detour", { minutes: detourMin })}
                        </FieldLabel>
                        <Slider
                            min={0}
                            max={40}
                            step={5}
                            value={[detourMin]}
                            onValueChange={([v]) => setDetourMin(v)}
                        />
                        <FieldDescription>{t("detourHint")}</FieldDescription>
                    </Field>
                    <label className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex items-center gap-2">
                            <Zap className="size-4 text-brand" />
                            {t("instant")}
                        </span>
                        <Switch
                            checked={instant}
                            onCheckedChange={setInstant}
                        />
                    </label>
                    <Textarea
                        rows={2}
                        placeholder={t("comment")}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                    />
                </>
            ),
        },
        {
            key: "price",
            title: t("seatPrice"),
            content: (
                <>
                    {route && (
                        <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card/50 p-4">
                            <div className="flex items-end justify-between">
                                <span className="text-3xl font-semibold tabular-nums">
                                    {f.price(effectivePrice)}
                                </span>
                                <span className="text-sm text-muted-foreground">
                                    {t("cap", { price: f.price(cap) })}
                                </span>
                            </div>
                            <Slider
                                min={10}
                                max={Math.max(10, cap)}
                                step={10}
                                value={[effectivePrice]}
                                onValueChange={([v]) => setPriceValue(v)}
                            />
                            <p className="text-xs text-muted-foreground">
                                {t(
                                    route.cost.toll_rub > 0
                                        ? "priceExplainToll"
                                        : "priceExplain",
                                    {
                                        total: f.price(route.cost.total_rub),
                                        fuel: f.price(route.cost.fuel_rub),
                                        toll: f.price(route.cost.toll_rub),
                                        parts: seats + 1,
                                        seats: f.seats(seats),
                                    },
                                )}
                            </p>
                        </div>
                    )}
                    {/* Перед публикацией — что уедет в поиск: шаги позади, и
                        проверять набранное человеку больше негде. */}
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
                                {f.day(`${date}T12:00:00`)}, {clock}
                            </dd>
                        </div>
                        <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">
                                {t("carAndSeats")}
                            </dt>
                            <dd className="min-w-0 truncate text-right">
                                {car && `${car.brand} ${car.model}, `}
                                {f.seats(seats)}
                            </dd>
                        </div>
                    </dl>
                    {/* Сервер проверяет поездку целиком, поэтому его ошибки
                        показываем здесь списком: видно, на какой шаг вернуться. */}
                    {Object.entries(fieldErrors).map(([field, message]) => (
                        <p key={field} className="text-sm text-destructive">
                            {message}
                        </p>
                    ))}
                </>
            ),
        },
    ];

    return (
        <OfferWizard
            role="driver"
            chosen={chosen}
            query={{ from, to, date, seats }}
            title={t("title")}
            steps={steps}
            submit={{
                label: t("publish"),
                disabled: !route || !car,
                pending: publish.isPending,
                run: () => publish.mutate(),
            }}
            map={
                <OfferMap
                    from={from}
                    to={to}
                    lines={lines}
                    active={Math.min(routeIndex, Math.max(0, lines.length - 1))}
                    risky={risky}
                />
            }
        />
    );
}
