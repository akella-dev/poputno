import { createHash } from "node:crypto";
import { parseCookie } from "cookie";
import type { Redis } from "ioredis";

/**
 * Пользователь сокета — по той же cookie `sid`, что и у api: в Redis лежит
 * `sess:<sha256(токен)>` → id пользователя. Гость (без cookie) тоже может
 * подключиться — ему доступен только просмотр по ссылке «где я».
 */
export async function userFromCookie(redis: Redis, header: string | undefined): Promise<string | null> {
    const token = header ? parseCookie(header).sid : undefined;
    if (!token) return null;
    const userId = await redis.get("sess:" + createHash("sha256").update(token).digest("hex"));
    return userId ?? null;
}
