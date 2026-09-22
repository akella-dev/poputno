import { Coins, MessagesSquare, Radio, ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";

const SAFETY = [
    { key: "profile", icon: ShieldCheck },
    { key: "live", icon: Radio },
    { key: "chat", icon: MessagesSquare },
    { key: "price", icon: Coins },
] as const;

/**
 * Безопасность в поездке — четыре обещания сервиса. Вопрос «с кем я еду»
 * возникает раньше, чем «куда», поэтому блок стоит на главной, до призыва
 * опубликовать поездку.
 */
export async function Safety() {
    const t = await getTranslations("home");

    return (
        <>
            <div className="mb-6 flex max-w-2xl flex-col gap-3">
                <h2 className="text-3xl font-semibold tracking-tight">
                    {t("safetyTitle")}
                </h2>
                <p className="text-muted-foreground">{t("safetyLead")}</p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {SAFETY.map(({ key, icon: Icon }) => (
                    <li
                        key={key}
                        className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-card/40 p-6"
                    >
                        <div className="mb-2 flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand ring-1 ring-brand/20">
                            <Icon className="size-5" />
                        </div>
                        <h3 className="font-medium">
                            {t(`safety.${key}.title`)}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                            {t(`safety.${key}.text`)}
                        </p>
                    </li>
                ))}
            </ul>
        </>
    );
}
