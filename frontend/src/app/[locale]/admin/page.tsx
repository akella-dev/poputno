import { Dashboard } from "@/components/admin/dashboard";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", {
    path: "/admin",
    index: false,
});

export default function AdminPage() {
    return <Dashboard />;
}
