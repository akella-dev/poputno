import { LogsView } from "@/components/admin/logs";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", { index: false });

/** Фильтры можно передать ссылкой: со сводки сюда ведут «ошибки за сутки». */
export default async function AdminLogsPage({
    searchParams,
}: PageProps<"/[locale]/admin/logs">) {
    const params = await searchParams;
    const single = (value: string | string[] | undefined) =>
        typeof value === "string" ? value : undefined;

    return (
        <LogsView
            initial={{
                level: single(params.level),
                channel: single(params.channel),
                user: single(params.user),
                q: single(params.q),
            }}
        />
    );
}
