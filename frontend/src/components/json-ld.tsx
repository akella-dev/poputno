/**
 * Разметка Schema.org для поисковиков и ИИ-ответов. `<` экранируем: в данные
 * попадают имена и подписи от людей, а это JSON внутри HTML (совет из
 * документации Next).
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
    return (
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
                __html: JSON.stringify(data).replace(/</g, "\\u003c"),
            }}
        />
    );
}
