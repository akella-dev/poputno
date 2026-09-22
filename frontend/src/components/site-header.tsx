"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    Bell,
    CarFront,
    LogOut,
    Map,
    Menu,
    MessageCircle,
    Plus,
    Radar,
    Search,
    Settings,
    ShieldCheck,
    Ticket,
    UserRound,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useState } from "react";

import {
    LocaleSwitcher,
    LOCALE_NAME,
    useSwitchLocale,
} from "@/components/locale-switcher";
import { Logo } from "@/components/logo";
import { THEMES, ThemeToggle } from "@/components/theme-toggle";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { api } from "@/lib/api";
import { useFormat } from "@/lib/format";
import { useMe, useSessionActions } from "@/lib/session";
import type { Notification } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV = [
    { href: "/search", key: "search", icon: Search },
    { href: "/offer", key: "offer", icon: Plus },
    { href: "/demand", key: "demand", icon: Radar },
] as const;

type InboxData = {
    items: Notification[];
    unread: number;
    unread_messages: number;
};

function useInbox(enabled: boolean) {
    return useQuery({
        queryKey: ["notifications"],
        queryFn: () => api<InboxData>("/notifications"),
        refetchInterval: 60_000,
        enabled,
    });
}

/**
 * Шапка. Широкая (от lg): разделы, язык, тема, сообщения, уведомления,
 * аккаунт. Узкая: логотип, уведомления, аккаунт и меню — всё остальное в
 * выдвижной панели, так шапка помещается и на 320px.
 */
export function SiteHeader() {
    const t = useTranslations("header");
    const pathname = usePathname();
    const { data: me, isLoading } = useMe();
    const { data: inbox } = useInbox(!!me);

    return (
        <header className="sticky top-0 z-40 h-14 border-b border-border/60 bg-background/80 backdrop-blur-xl">
            <div className="mx-auto flex h-full max-w-7xl items-center gap-2 px-4 sm:gap-4">
                <Logo className="shrink-0" />
                <nav className="ml-4 hidden items-center gap-1 lg:flex">
                    {NAV.map(({ href, key, icon: Icon }) => (
                        <Button
                            key={href}
                            asChild
                            variant="ghost"
                            size="sm"
                            className={cn(
                                "text-muted-foreground",
                                pathname.startsWith(href) &&
                                    "bg-muted text-foreground",
                            )}
                        >
                            <Link href={href}>
                                <Icon data-icon="inline-start" />
                                {t(`nav.${key}`)}
                            </Link>
                        </Button>
                    ))}
                </nav>
                <div className="ml-auto flex items-center gap-1">
                    <LocaleSwitcher className="hidden lg:inline-flex" />
                    <div className="hidden lg:block">
                        <ThemeToggle />
                    </div>
                    {isLoading ? null : me ? (
                        <>
                            <Button
                                asChild
                                variant="ghost"
                                size="icon"
                                className="relative hidden sm:inline-flex"
                                aria-label={t("messages")}
                            >
                                <Link href="/messages">
                                    <MessageCircle />
                                    <Counter
                                        value={inbox?.unread_messages ?? 0}
                                    />
                                </Link>
                            </Button>
                            <Inbox data={inbox} />
                            <UserMenu
                                name={me.name}
                                seed={me.avatar_seed}
                                src={me.avatar_url}
                                email={me.email}
                                staff={me.role !== "user"}
                            />
                        </>
                    ) : (
                        <>
                            <Button asChild variant="ghost" size="sm">
                                <Link
                                    href={`/login?next=${encodeURIComponent(pathname)}`}
                                >
                                    {t("signIn")}
                                </Link>
                            </Button>
                            <Button
                                asChild
                                size="sm"
                                className="hidden sm:inline-flex"
                            >
                                <Link href="/register">{t("signUp")}</Link>
                            </Button>
                        </>
                    )}
                    <MobileMenu
                        signedIn={!!me}
                        unreadMessages={inbox?.unread_messages ?? 0}
                    />
                </div>
            </div>
        </header>
    );
}

/** Узкий экран: разделы, язык и тема — в панели справа. */
function MobileMenu({
    signedIn,
    unreadMessages,
}: {
    signedIn: boolean;
    unreadMessages: number;
}) {
    const t = useTranslations("header");
    const tt = useTranslations("theme");
    const pathname = usePathname();
    const { theme, setTheme } = useTheme();
    const { active, choose } = useSwitchLocale();
    const [open, setOpen] = useState(false);

    const item =
        "flex h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground";

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="lg:hidden"
                    aria-label={t("menu")}
                >
                    <Menu />
                </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 gap-0 p-0">
                <SheetHeader className="border-b border-border/60 p-4">
                    <SheetTitle>{t("menu")}</SheetTitle>
                </SheetHeader>
                <nav className="flex flex-col gap-0.5 p-2">
                    {NAV.map(({ href, key, icon: Icon }) => (
                        <SheetClose key={href} asChild>
                            <Link
                                href={href}
                                className={cn(
                                    item,
                                    pathname.startsWith(href) &&
                                        "bg-muted font-medium",
                                )}
                            >
                                <Icon />
                                {t(`nav.${key}`)}
                            </Link>
                        </SheetClose>
                    ))}
                    {signedIn ? (
                        <SheetClose asChild>
                            <Link
                                href="/messages"
                                className={cn(
                                    item,
                                    pathname.startsWith("/messages") &&
                                        "bg-muted font-medium",
                                )}
                            >
                                <MessageCircle />
                                {t("messages")}
                                {unreadMessages > 0 && (
                                    <Badge className="ml-auto">
                                        {unreadMessages}
                                    </Badge>
                                )}
                            </Link>
                        </SheetClose>
                    ) : (
                        <SheetClose asChild>
                            <Link href="/register" className={item}>
                                <UserRound />
                                {t("signUp")}
                            </Link>
                        </SheetClose>
                    )}
                </nav>
                <div className="flex flex-col gap-4 border-t border-border/60 p-4">
                    <div className="flex flex-col gap-2">
                        <span className="text-xs text-muted-foreground">
                            {tt("title")}
                        </span>
                        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
                            {THEMES.map(({ value, icon: Icon }) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => setTheme(value)}
                                    className={cn(
                                        "flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-xs transition-colors [&_svg]:size-4",
                                        theme === value
                                            ? "bg-background text-foreground shadow-sm"
                                            : "text-muted-foreground hover:text-foreground",
                                    )}
                                >
                                    <Icon />
                                    {tt(`${value}Short`)}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="flex flex-col gap-2">
                        <span className="text-xs text-muted-foreground">
                            {t("language")}
                        </span>
                        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
                            {routing.locales.map((locale) => (
                                <button
                                    key={locale}
                                    type="button"
                                    onClick={() => choose(locale)}
                                    className={cn(
                                        "rounded-lg px-2 py-2 text-sm transition-colors",
                                        active === locale
                                            ? "bg-background text-foreground shadow-sm"
                                            : "text-muted-foreground hover:text-foreground",
                                    )}
                                >
                                    {LOCALE_NAME[locale]}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </SheetContent>
        </Sheet>
    );
}

function Inbox({ data }: { data: InboxData | undefined }) {
    const t = useTranslations("header");
    const f = useFormat();
    const client = useQueryClient();
    const router = useRouter();
    const readAll = useMutation({
        mutationFn: () => api("/notifications/read", { method: "POST" }),
        onSuccess: () =>
            client.invalidateQueries({ queryKey: ["notifications"] }),
    });

    return (
        <Popover
            onOpenChange={(open) =>
                !open && (data?.unread ?? 0) > 0 && readAll.mutate()
            }
        >
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="relative"
                    aria-label={t("notifications")}
                >
                    <Bell />
                    <Counter value={data?.unread ?? 0} />
                </Button>
            </PopoverTrigger>
            {/*
                Высота: не больше 28rem и не больше того, что осталось до края
                экрана (переменную считает Radix) — на телефоне список не уезжает
                под границу окна. Заголовок закреплён, прокручивается только лента.
            */}
            <PopoverContent
                align="end"
                className="flex max-h-[min(28rem,var(--radix-popover-content-available-height))] w-[min(24rem,calc(100vw-2rem))] flex-col gap-0 overflow-hidden p-0"
            >
                <div className="flex shrink-0 items-center justify-between border-b px-4 py-3">
                    <span className="text-sm font-medium">
                        {t("notifications")}
                    </span>
                    {(data?.unread ?? 0) > 0 && (
                        <Badge variant="secondary">
                            {t("unread", { count: data?.unread ?? 0 })}
                        </Badge>
                    )}
                </div>
                {/*
                    Прокрутка — своя, а не ScrollArea: её вьюпорт живёт на
                    height:100%, а у flex-элемента с max-height высота для
                    процентов неопределённая — вьюпорт вырастает по содержимому,
                    и список вываливается из поповера. overscroll-contain не даёт
                    докрутить страницу под открытым списком.
                */}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    {data?.items.length ? (
                        <ul className="divide-y">
                            {data.items.map((n) => (
                                <li key={n.id}>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            n.link && router.push(n.link)
                                        }
                                        className={cn(
                                            "flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-muted/50",
                                            !n.read_at && "bg-brand/5",
                                        )}
                                    >
                                        <span className="flex items-center gap-2 text-sm font-medium">
                                            {!n.read_at && (
                                                <span className="size-1.5 shrink-0 rounded-full bg-brand" />
                                            )}
                                            {n.title}
                                        </span>
                                        <span className="text-xs text-muted-foreground">
                                            {n.body}
                                        </span>
                                        <span className="text-[11px] text-muted-foreground/70">
                                            {f.relativeDay(n.created_at)},{" "}
                                            {f.time(n.created_at)}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                            {t("quiet")}
                        </p>
                    )}
                </div>
            </PopoverContent>
        </Popover>
    );
}

function Counter({ value }: { value: number }) {
    if (value <= 0) return null;
    return (
        <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-brand-foreground">
            {value > 9 ? "9+" : value}
        </span>
    );
}

function UserMenu({
    name,
    seed,
    src,
    email,
    staff,
}: {
    name: string;
    seed: string;
    src?: string | null;
    email: string;
    /** Сотруднику — ссылка в админку; доступ всё равно проверяет API. */
    staff: boolean;
}) {
    const t = useTranslations("header");
    const ta = useTranslations("admin");
    const { signOut } = useSessionActions();
    const items = [
        { href: "/me/trips", key: "myTrips", icon: CarFront },
        { href: "/me/bookings", key: "myBookings", icon: Ticket },
        { href: "/me/requests", key: "myRequests", icon: Map },
        { href: "/me/profile", key: "myProfile", icon: Settings },
        { href: "/me/cars", key: "myCars", icon: UserRound },
    ] as const;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className="ml-1 shrink-0 rounded-full ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <UserAvatar name={name} seed={seed} src={src} size="sm" />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="flex flex-col">
                    <span className="truncate">{name}</span>
                    <span className="truncate text-xs font-normal text-muted-foreground">
                        {email}
                    </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {items.map(({ href, key, icon: Icon }) => (
                    <DropdownMenuItem key={href} asChild>
                        <Link href={href}>
                            <Icon />
                            {t(key)}
                        </Link>
                    </DropdownMenuItem>
                ))}
                {staff && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem asChild>
                            <Link href="/admin">
                                <ShieldCheck />
                                {ta("title")}
                            </Link>
                        </DropdownMenuItem>
                    </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void signOut()}>
                    <LogOut />
                    {t("signOut")}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
