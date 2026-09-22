import { SystemView } from "@/components/admin/system";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", { index: false });

export default function AdminSystemPage() {
    return <SystemView />;
}
