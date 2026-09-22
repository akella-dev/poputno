import { AuditView } from "@/components/admin/audit";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", { index: false });

export default function AdminAuditPage() {
    return <AuditView />;
}
