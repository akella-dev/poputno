import { getLocale } from "next-intl/server";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth-form";
import { pageMetadata } from "@/i18n/metadata";
import { redirect } from "@/i18n/navigation";
import { safeNext } from "@/lib/safe-next";
import { getMe } from "@/lib/server/session";

export const generateMetadata = pageMetadata("register", {
    path: "/register",
    index: false,
});

export default async function RegisterPage({
    searchParams,
}: PageProps<"/[locale]/register">) {
    // Уже вошёл — сразу туда, куда шёл.
    if (await getMe()) {
        redirect({
            href: safeNext((await searchParams).next),
            locale: await getLocale(),
        });
    }
    return (
        <Suspense>
            <AuthForm mode="register" />
        </Suspense>
    );
}
