/**
 * Форматирование — как во фронтах `../akella` (@akella/config/prettier), но
 * без приватного пакета: проект автономный. Классы Tailwind сортирует плагин;
 * путь к стилям он резолвит относительно этого файла.
 *
 * @type {import("prettier").Config}
 */
const config = {
    semi: true,
    singleQuote: false,
    trailingComma: "all",
    printWidth: 80,
    tabWidth: 4,
    plugins: ["prettier-plugin-tailwindcss"],
    tailwindFunctions: ["cn", "cva"],
    tailwindStylesheet: "./src/app/globals.css",
};

export default config;
