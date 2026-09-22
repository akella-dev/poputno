import { pageMetadata } from "@/i18n/metadata";
import { ShareView } from "@/components/live/share-view";

export const generateMetadata = pageMetadata("share", { index: false });

export default async function SharePage({
    params,
}: PageProps<"/[locale]/share/[token]">) {
    const { token } = await params;
    return <ShareView token={token} />;
}
