import { AdminShell } from "@/components/admin/shell";
import { serverApi } from "@/lib/server/api";
import { Prefetched } from "@/lib/server/prefetched";
import { requireMe } from "@/lib/server/session";
import type { AdminSession } from "@/lib/types";

/**
 * Каркас админки. Состояние доступа спрашиваем на сервере: страница сразу
 * знает, показывать содержимое, окно с кодом или отказ, без мигания. Сам
 * доступ это не даёт — каждый запрос к `/admin/*` API проверяет заново.
 */
export default async function AdminLayout({
    children,
}: LayoutProps<"/[locale]/admin">) {
    const me = await requireMe("/admin");
    const session = await serverApi<AdminSession>("/admin/session").catch(
        () => ({ staff: false }) as AdminSession,
    );

    return (
        <Prefetched
            data={[
                [["me"], me],
                [["admin", "session"], session],
            ]}
        >
            <AdminShell initial={session}>{children}</AdminShell>
        </Prefetched>
    );
}
