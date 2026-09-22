/**
 * Куда вернуть после входа. Только путь своего сайта: `//evil.com` тоже
 * начинается со слэша, но браузер поймёт его как чужой домен.
 */
export function safeNext(value: unknown): string {
    return typeof value === "string" &&
        value.startsWith("/") &&
        !value.startsWith("//") &&
        !value.startsWith("/\\")
        ? value
        : "/";
}
