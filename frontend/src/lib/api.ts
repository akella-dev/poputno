// Клиент API. В браузере — тот же origin (nginx проксирует /api/v1),
// на сервере Next — внутренний адрес nginx в docker-сети.

import { useTranslations } from "next-intl";

export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly fields: Record<string, string>;
    /** Текст для человека от API (уже на языке страницы); пусто — API не ответил JSON. */
    readonly text: string;

    constructor(
        status: number,
        code: string,
        text: string,
        fields: Record<string, string> = {},
    ) {
        // В message — и для логов: «HTTP 502 http_error», если текста нет.
        super(text || `HTTP ${status} ${code}`);
        this.status = status;
        this.code = code;
        this.fields = fields;
        this.text = text;
    }
}

type Query = Record<string, string | number | boolean | null | undefined>;

export type RequestOptions = {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    query?: Query;
    signal?: AbortSignal;
    /** Серверный вызов: cookie пользователя пробрасывается вручную. */
    cookie?: string;
    /** Язык ответа (ошибки, подписи); в браузере — язык страницы. */
    locale?: string;
    /**
     * Серверный вызов для публичной страницы: ответ кэшируется Next на столько
     * секунд (ISR). Без него — всегда свежий ответ.
     */
    revalidate?: number;
};

function base(): string {
    if (typeof window !== "undefined") return "";
    // Адрес задаётся в .env (docker compose передаёт его контейнеру, при
    // локальном запуске Next читает frontend/.env). Значение в коде —
    // последняя подстраховка, чтобы сборка не падала без окружения.
    return process.env.API_INTERNAL_URL ?? "http://nginx";
}

export function buildQuery(query: Query | undefined): string {
    if (!query) return "";
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "")
            params.set(key, String(value));
    }
    const s = params.toString();
    return s ? `?${s}` : "";
}

export async function api<T>(
    path: string,
    options: RequestOptions = {},
): Promise<T> {
    const form = options.body instanceof FormData;
    const headers: Record<string, string> = { Accept: "application/json" };
    // Для FormData заголовок ставит сам браузер — с границей multipart.
    if (options.body !== undefined && !form)
        headers["Content-Type"] = "application/json";
    if (options.cookie) headers.Cookie = options.cookie;
    // API отвечает на языке страницы: тексты ошибок, подписи точек, погода.
    const locale =
        options.locale ??
        (typeof document !== "undefined" ? document.documentElement.lang : "");
    if (locale) headers["Accept-Language"] = locale;

    const response = await fetch(
        `${base()}/api/v1${path}${buildQuery(options.query)}`,
        {
            method: options.method ?? "GET",
            headers,
            body: form
                ? (options.body as FormData)
                : options.body !== undefined
                  ? JSON.stringify(options.body)
                  : undefined,
            credentials: "same-origin",
            ...(options.revalidate !== undefined
                ? { next: { revalidate: options.revalidate } }
                : { cache: "no-store" as const }),
            signal: options.signal,
        },
    );

    if (response.status === 204) return undefined as T;
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const error = data?.error ?? {};
        throw new ApiError(
            response.status,
            error.code ?? "http_error",
            error.message ?? "",
            error.fields ?? {},
        );
    }
    return data as T;
}

/**
 * Человеческий текст ошибки для тоста. Текст ошибки API уже на языке страницы;
 * свой текст нужен, только когда сервер не ответил или ответил не JSON.
 */
export function useErrorText(): (error: unknown) => string {
    const t = useTranslations("errors");
    return (error) => {
        if (error instanceof ApiError) {
            const fields = Object.values(error.fields);
            if (fields.length > 0) return fields.join(". ");
            if (error.text) return error.text;
            return t("unavailable");
        }
        return t("network");
    };
}
