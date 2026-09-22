import {
    BadgeCheck,
    CarFront,
    MapPinned,
    Search,
    SendHorizontal,
    UsersRound,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Faq } from "@/components/faq";
import { PopularDirections } from "@/components/landing/popular";
import type { SearchRole } from "@/components/search/search-role-switch";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { serverApi } from "@/lib/server/api";
import type { Overview } from "@/lib/types";

const STATS = ["trips", "seats", "cities", "requests"] as const;
/** Шаги и вопросы у ролей свои: попутчик ищет машину, водитель — попутчиков. */
const STEPS = {
    passenger: [
        { key: "passengerSteps.route", icon: Search },
        { key: "passengerSteps.pick", icon: MapPinned },
        { key: "passengerSteps.confirm", icon: BadgeCheck },
    ],
    driver: [
        { key: "driverSteps.route", icon: CarFront },
        { key: "driverSteps.see", icon: UsersRound },
        { key: "driverSteps.invite", icon: SendHorizontal },
    ],
} as const;
const FAQ = {
    passenger: [
        "faq.route",
        "faq.price",
        "faq.pickup",
        "faq.transfer",
        "faq.confirm",
        "faq.cancel",
    ],
    driver: ["faq.detour", "faq.seatPrice", "faq.order", "faq.draft"],
} as const;

/**
 * Что показывать на «Найти», пока маршрут не задан. Форма без выдачи занимает
 * пятую часть экрана, а дальше человеку нужны ответы: куда ездят, как считается
 * цена, что с безопасностью. Блок серверный — приходит в HTML вместе со
 * страницей, поэтому его видят и поисковик, и человек без JavaScript.
 */
export async function SearchIntro({ role }: { role: SearchRole }) {
    const t = await getTranslations("searchIntro");
    const home = await getTranslations("home");
    // Те же счётчики, что в шапке главной: цифры живые, а не нарисованные.
    const overview = await serverApi<Overview>("/overview", {
        auth: false,
        revalidate: 60,
    }).catch(() => null);
    const faq = FAQ[role];

    return (
        <div className="flex flex-col gap-12 pb-10">
            {overview && (
                <ul className="-mt-2 flex flex-wrap gap-2">
                    {STATS.map((key) => (
                        <li
                            key={key}
                            className="flex items-baseline gap-1.5 rounded-full border border-border/60 bg-card/50 px-3 py-1.5 text-xs"
                        >
                            <span className="text-sm font-semibold tabular-nums">
                                {overview.stats[key]}
                            </span>
                            <span className="text-muted-foreground">
                                {home(`stats.${key}`, {
                                    count: overview.stats[key],
                                })}
                            </span>
                        </li>
                    ))}
                </ul>
            )}

            <PopularDirections heading />

            <section className="flex flex-col gap-4">
                <h2 className="text-lg font-medium">{t("stepsTitle")}</h2>
                <ol className="grid gap-3 sm:grid-cols-3">
                    {STEPS[role].map(({ key, icon: Icon }, i) => (
                        <li
                            key={key}
                            className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-card/40 p-4"
                        >
                            <span className="flex items-center gap-2">
                                <span className="flex size-8 items-center justify-center rounded-xl bg-brand/10 text-brand ring-1 ring-brand/20">
                                    <Icon className="size-4" />
                                </span>
                                <span className="text-xs text-muted-foreground tabular-nums">
                                    {t("step", { index: i + 1 })}
                                </span>
                            </span>
                            <span className="font-medium">
                                {t(`${key}.title`)}
                            </span>
                            <span className="text-sm text-muted-foreground">
                                {t(`${key}.text`)}
                            </span>
                        </li>
                    ))}
                </ol>
            </section>

            {/* Призыв ведёт в обе стороны: не нашлось попутки — оставьте запрос,
                едете сами — опубликуйте поездку. Сеть растёт с обеих. */}
            <section className="flex flex-col gap-4 rounded-3xl border border-brand/25 bg-brand/5 p-6 sm:p-8">
                <div className="flex flex-col gap-2">
                    <h2 className="text-xl font-semibold tracking-tight">
                        {t(`${role}Banner.title`)}
                    </h2>
                    <p className="max-w-2xl text-sm text-muted-foreground">
                        {t(`${role}Banner.text`)}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button asChild>
                        <Link
                            href={
                                role === "driver"
                                    ? "/offer"
                                    : "/offer?as=passenger"
                            }
                        >
                            {t(`${role}Banner.cta`)}
                        </Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link href={role === "driver" ? "/demand" : "/offer"}>
                            {t(`${role}Banner.alt`)}
                        </Link>
                    </Button>
                </div>
            </section>

            <Faq
                title={t("faqTitle")}
                items={faq.map((key) => ({
                    q: t(`${key}.q`),
                    a: t(`${key}.a`),
                }))}
            />
        </div>
    );
}
