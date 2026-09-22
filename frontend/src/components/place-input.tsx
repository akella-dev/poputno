"use client";

import {
    Building2,
    Crosshair,
    Loader2,
    MapPin,
    Navigation2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import {
    Popover,
    PopoverAnchor,
    PopoverContent,
} from "@/components/ui/popover";
import { api } from "@/lib/api";
import type { Place, Point } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
    value: Place | null;
    onChange: (place: Place | null) => void;
    placeholder: string;
    icon?: ReactNode;
    near?: Point | null;
    className?: string;
    autoFocus?: boolean;
    invalid?: boolean;
};

/**
 * Поле места: населённые пункты из своей базы (мгновенно, с опечатками) и
 * адреса через Photon. Город ищется «гибко» — весь город, адрес — пешком.
 */
export function PlaceInput({
    value,
    onChange,
    placeholder,
    icon,
    near,
    className,
    autoFocus,
    invalid,
}: Props) {
    const t = useTranslations("place");
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState(value?.label ?? "");
    const [items, setItems] = useState<Place[]>([]);
    const [loading, setLoading] = useState(false);
    const [locating, setLocating] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const [prevValue, setPrevValue] = useState(value);

    // Значение сменили снаружи (обмен местами, выбор) — показываем его подпись.
    if (value !== prevValue) {
        setPrevValue(value);
        setQuery(value?.label ?? "");
    }

    const q = query.trim();
    const searching = open && q.length >= 2 && q !== value?.label;
    const visible = searching ? items : [];

    useEffect(() => {
        if (!searching) return;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            setLoading(true);
            api<{ items: Place[] }>("/geo/search", {
                query: {
                    q,
                    near: near ? `${near.lat},${near.lon}` : undefined,
                },
                signal: controller.signal,
            })
                .then((r) => setItems(r.items))
                .catch(() => undefined)
                .finally(() => setLoading(false));
        }, 180);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [q, searching, near]);

    function choose(place: Place) {
        onChange(place);
        setQuery(place.label);
        setOpen(false);
    }

    function locate() {
        if (!navigator.geolocation) return;
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                const point = {
                    lat: pos.coords.latitude,
                    lon: pos.coords.longitude,
                };
                const res = await api<{
                    place: { label: string; sublabel: string };
                }>("/geo/reverse", {
                    query: { point: `${point.lat},${point.lon}` },
                }).catch(() => null);
                choose({
                    id: "geo",
                    source: "geo",
                    label: res?.place.label ?? t("myLocation"),
                    sublabel: res?.place.sublabel ?? "",
                    point,
                    radius_m: 1200,
                });
                setLocating(false);
            },
            () => setLocating(false),
            { enableHighAccuracy: true, timeout: 10_000 },
        );
    }

    return (
        <Popover
            // `searching` в условии — чтобы пустой ответ не молчал: место вне
            // рабочего региона мы не найдём, и об этом надо сказать.
            open={open && (searching || q.length < 2)}
            onOpenChange={setOpen}
        >
            <PopoverAnchor asChild>
                <label
                    className={cn(
                        "flex h-12 items-center gap-2.5 rounded-xl border border-input bg-input/30 px-3 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
                        invalid && "border-destructive/60",
                        className,
                    )}
                >
                    <span className="text-muted-foreground [&_svg]:size-4">
                        {icon ?? <MapPin />}
                    </span>
                    <input
                        ref={inputRef}
                        value={query}
                        autoFocus={autoFocus}
                        placeholder={placeholder}
                        onFocus={() => setOpen(true)}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setOpen(true);
                            if (value) onChange(null);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && visible[0]) {
                                e.preventDefault();
                                choose(visible[0]);
                            }
                            if (e.key === "Escape") setOpen(false);
                        }}
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                        aria-autocomplete="list"
                    />
                    {loading && (
                        <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    )}
                    {value?.sublabel && !loading && (
                        <span className="hidden max-w-32 truncate text-xs text-muted-foreground sm:block">
                            {value.sublabel}
                        </span>
                    )}
                </label>
            </PopoverAnchor>
            <PopoverContent
                align="start"
                className="w-(--radix-popover-trigger-width) min-w-[min(20rem,calc(100vw-2rem))] p-0"
                onOpenAutoFocus={(e) => e.preventDefault()}
            >
                <Command shouldFilter={false}>
                    <CommandList>
                        {q.length < 2 ? (
                            <CommandGroup>
                                <CommandItem
                                    onSelect={locate}
                                    disabled={locating}
                                >
                                    {locating ? (
                                        <Loader2 className="animate-spin" />
                                    ) : (
                                        <Crosshair />
                                    )}
                                    {t("myLocation")}
                                </CommandItem>
                            </CommandGroup>
                        ) : (
                            <>
                                <CommandEmpty>
                                    {loading ? (
                                        t("searching")
                                    ) : (
                                        <span className="flex flex-col gap-1">
                                            {t("nothing")}
                                            {/* Чаще всего причина не в опечатке,
                                                а в том, что место вне региона. */}
                                            <span className="text-xs text-muted-foreground">
                                                {t("nothingHint")}
                                            </span>
                                        </span>
                                    )}
                                </CommandEmpty>
                                <CommandGroup>
                                    {visible.map((place) => (
                                        <CommandItem
                                            key={place.id + place.label}
                                            value={place.id + place.label}
                                            onSelect={() => choose(place)}
                                            className="gap-3 py-2"
                                        >
                                            {place.source === "place" ? (
                                                <Building2 className="text-brand" />
                                            ) : (
                                                <Navigation2 className="text-brand-2" />
                                            )}
                                            <span className="flex min-w-0 flex-col">
                                                <span className="truncate text-sm">
                                                    {place.label}
                                                </span>
                                                {place.sublabel && (
                                                    <span className="truncate text-xs text-muted-foreground">
                                                        {place.sublabel}
                                                    </span>
                                                )}
                                            </span>
                                            {place.source === "place" &&
                                                place.kind_label && (
                                                    <span className="ml-auto text-[11px] text-muted-foreground">
                                                        {place.kind_label}
                                                    </span>
                                                )}
                                        </CommandItem>
                                    ))}
                                </CommandGroup>
                            </>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
