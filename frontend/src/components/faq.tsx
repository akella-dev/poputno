import { ChevronDown } from "lucide-react";

import { JsonLd } from "@/components/json-ld";

/**
 * Частые вопросы: нативный `details` и разметка Schema.org рядом.
 *
 * Без JavaScript: ответы раскрываются силами браузера и лежат в HTML даже
 * свёрнутыми — их видит и поиск, и человек с отключёнными скриптами. Тексты
 * компонент получает готовыми, поэтому его зовут и главная, и поиск со своими
 * наборами вопросов.
 */
export function Faq({
    title,
    items,
    large = false,
}: {
    title: string;
    items: { q: string; a: string }[];
    /** Заголовок вровень с остальными разделами страницы — для главной. */
    large?: boolean;
}) {
    return (
        <section className="flex flex-col gap-4">
            <h2
                className={
                    large
                        ? "mb-2 text-3xl font-semibold tracking-tight"
                        : "text-lg font-medium"
                }
            >
                {title}
            </h2>
            <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60 bg-card/40">
                {items.map((item) => (
                    <details key={item.q} className="group px-4">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3.5 font-medium marker:content-none [&::-webkit-details-marker]:hidden">
                            {item.q}
                            <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                        </summary>
                        <p className="pb-4 text-sm text-pretty text-muted-foreground">
                            {item.a}
                        </p>
                    </details>
                ))}
            </div>
            <JsonLd
                data={{
                    "@context": "https://schema.org",
                    "@type": "FAQPage",
                    mainEntity: items.map((item) => ({
                        "@type": "Question",
                        name: item.q,
                        acceptedAnswer: { "@type": "Answer", text: item.a },
                    })),
                }}
            />
        </section>
    );
}
