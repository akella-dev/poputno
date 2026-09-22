// Настройки только из окружения: их раздаёт docker compose из .env в корне
// проекта. Значений по умолчанию нет намеренно — молча уехать на чужую базу
// хуже, чем не запуститься с понятным сообщением.
const env = (key: string): string => {
    const value = process.env[key];
    if (!value) {
        throw new Error(
            `Не задана переменная окружения ${key}. Скопируйте .env.example в .env — там все настройки стенда.`,
        );
    }
    return value;
};

export const config = {
    port: Number(env("PORT")),
    redisUrl: env("REDIS_URL"),
    databaseUrl: env("DATABASE_URL"),
    corsOrigin: env("CORS_ORIGIN"),
};

/** Плоский JSON-лог в stdout — как у api. */
export function log(level: "info" | "warn" | "error", message: string, context: Record<string, unknown> = {}): void {
    process.stdout.write(
        JSON.stringify({ ts: new Date().toISOString(), level, service: "poputno-realtime", message, context }) + "\n",
    );
}
