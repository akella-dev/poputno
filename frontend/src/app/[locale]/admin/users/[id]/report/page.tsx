import { UserReport } from "@/components/admin/user-report";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", { index: false });

/** Основание приходит адресом: справку можно открыть повторно и распечатать. */
export default async function AdminUserReportPage({
    params,
    searchParams,
}: PageProps<"/[locale]/admin/users/[id]/report">) {
    const { id } = await params;
    const { reason } = await searchParams;

    return (
        <UserReport id={id} reason={typeof reason === "string" ? reason : ""} />
    );
}
