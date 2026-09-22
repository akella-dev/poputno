import { UsersView } from "@/components/admin/users";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", { index: false });

export default function AdminUsersPage() {
    return <UsersView />;
}
