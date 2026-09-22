import { UserCard } from "@/components/admin/user-card";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", { index: false });

export default async function AdminUserPage({
    params,
}: PageProps<"/[locale]/admin/users/[id]">) {
    const { id } = await params;
    return <UserCard id={id} />;
}
