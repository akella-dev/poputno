import { ContentView } from "@/components/admin/content";
import { pageMetadata } from "@/i18n/metadata";

export const generateMetadata = pageMetadata("admin", { index: false });

export default function AdminContentPage() {
    return <ContentView />;
}
