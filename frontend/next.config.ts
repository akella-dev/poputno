import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
    reactCompiler: true,
    // Боевой образ (APP_ENV=prod) — самодостаточный сервер из .next/standalone:
    // в нём только используемые зависимости, а не весь node_modules.
    output: "standalone",
    // Движок сайта в заголовках не называем — как и версию PHP у api.
    poweredByHeader: false,
};

export default withNextIntl(nextConfig);
