import { MeNav } from "@/components/me/me-nav";
import { SiteFooter } from "@/components/site-footer";
import { Prefetched } from "@/lib/server/prefetched";
import { requireMe } from "@/lib/server/session";

// Кабинет: сессию проверяет сервер до рендера (гостя без cookie раньше
// развернёт proxy). Данные всё равно отдаёт только API — это не единственная защита.
export default async function MeLayout({
    children,
}: LayoutProps<"/[locale]/me">) {
    const me = await requireMe("/me");
    return (
        <Prefetched data={[[["me"], me]]}>
            <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8">
                <MeNav />
                {children}
            </div>
            <SiteFooter />
        </Prefetched>
    );
}
