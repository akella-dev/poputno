import { type OfferRole } from "@/components/offer/offer-wizard";
import { OfferView } from "@/components/offer/offer-view";
import { RequestForm } from "@/components/offer/request-form";
import { pageMetadata } from "@/i18n/metadata";
import { fromSearchParams, type SearchQuery } from "@/lib/search-params";
import { serverApi } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import { requireMe } from "@/lib/server/session";
import type { Car } from "@/lib/types";

export const generateMetadata = pageMetadata("offer", {
    path: "/offer",
    index: false,
});

export default async function OfferPage({
    searchParams,
}: PageProps<"/[locale]/offer">) {
    const me = await requireMe("/offer");
    const cars = await serverApi<{ items: Car[] }>("/me/cars");

    // Адрес разбираем на сервере: `useSearchParams` в форме отправил бы всю
    // страницу рисоваться в браузер, и вместо формы человек увидел бы скелет.
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
        if (typeof value === "string") search.set(key, value);
    }
    const parsed = fromSearchParams(search);
    const initial: Partial<SearchQuery> = {
        from: parsed.from,
        to: parsed.to,
        seats: parsed.seats,
        // Без даты в адресе форма сама подставит подходящую по умолчанию.
        date: search.get("date") ?? undefined,
    };

    // Сценарий по умолчанию — по профилю: с машиной человек пришёл публиковать
    // поездку, без машины — искать, кто подвезёт. Выбор всё равно за ним.
    const as = search.get("as");
    const chosen = as === "passenger" || as === "driver";
    const role: OfferRole = chosen
        ? as
        : cars.items.length > 0
          ? "driver"
          : "passenger";

    return (
        <Prefetched
            data={[
                [["me"], me],
                [["cars"], cars],
            ]}
        >
            {/* Роль названа в адресе — мастер открывается сразу на маршруте;
                пришли без неё — первым шагом будет выбор стороны. */}
            {role === "driver" ? (
                <OfferView initial={initial} me={me} chosen={chosen} />
            ) : (
                <RequestForm initial={initial} chosen={chosen} />
            )}
        </Prefetched>
    );
}
