import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    {
        // Ссылки и переходы — только через обёртки next-intl: иначе с английской
        // страницы человек уйдёт на русскую (адрес без префикса /en).
        files: ["src/**/*.{ts,tsx}"],
        ignores: ["src/i18n/**", "src/app/not-found.tsx"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: [
                        {
                            name: "next/link",
                            message: "Используйте Link из @/i18n/navigation.",
                        },
                        {
                            name: "next/navigation",
                            importNames: [
                                "useRouter",
                                "usePathname",
                                "redirect",
                                "permanentRedirect",
                            ],
                            message:
                                "Используйте обёртки из @/i18n/navigation.",
                        },
                    ],
                },
            ],
        },
    },
    // Override default ignores of eslint-config-next.
    globalIgnores([
        // Default ignores of eslint-config-next:
        ".next/**",
        "out/**",
        "build/**",
        "next-env.d.ts",
    ]),
]);

export default eslintConfig;
