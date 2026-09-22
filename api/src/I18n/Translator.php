<?php

declare(strict_types=1);

namespace App\I18n;

use MessageFormatter;

/**
 * Переводы API. Строки — в синтаксисе ICU MessageFormat, как у next-intl на
 * фронте: `{count, plural, one {# место} few {# места} other {# мест}}`.
 *
 * Язык запроса ставит LocaleMiddleware; worker переводит явным `$locale` —
 * на языке получателя уведомления или письма.
 */
final class Translator
{
    public const array LOCALES = ['ru', 'en'];
    public const string DEFAULT = 'ru';

    private string $locale = self::DEFAULT;

    /** @var array<string, array<string, string>> */
    private array $catalogs = [];

    public function __construct(private readonly string $dir)
    {
    }

    public function locale(): string
    {
        return $this->locale;
    }

    public function setLocale(string $locale): void
    {
        $this->locale = self::supported($locale);
    }

    public static function supported(?string $locale): string
    {
        return in_array($locale, self::LOCALES, true) ? $locale : self::DEFAULT;
    }

    /**
     * Первый поддерживаемый язык из Accept-Language (веса не учитываем: фронт
     * присылает ровно один язык — язык страницы).
     */
    public static function negotiate(string $header): ?string
    {
        foreach (explode(',', $header) as $part) {
            $tag = strtolower(substr(trim(explode(';', $part)[0]), 0, 2));
            if (in_array($tag, self::LOCALES, true)) {
                return $tag;
            }
        }

        return null;
    }

    /** Путь сайта на языке: русская версия без префикса, английская — под /en. */
    public static function path(string $path, string $locale): string
    {
        return $locale === 'en' ? '/en' . $path : $path;
    }

    /** @param array<string, scalar|null> $params */
    public function t(string $key, array $params = [], ?string $locale = null): string
    {
        $locale = self::supported($locale ?? $this->locale);
        $pattern = $this->catalog($locale)[$key] ?? $this->catalog(self::DEFAULT)[$key] ?? null;
        if ($pattern === null) {
            return $key;
        }
        if ($params === [] && !str_contains($pattern, '{')) {
            return $pattern;
        }
        $formatted = MessageFormatter::formatMessage($locale, $pattern, $params);

        return $formatted === false ? $pattern : $formatted;
    }

    public function message(Message $message, ?string $locale = null): string
    {
        return $this->t($message->key, $message->params, $locale);
    }

    /** @return array<string, string> */
    private function catalog(string $locale): array
    {
        if (!isset($this->catalogs[$locale])) {
            /** @var array<string, string> $catalog */
            $catalog = require $this->dir . '/' . $locale . '.php';
            $this->catalogs[$locale] = $catalog;
        }

        return $this->catalogs[$locale];
    }
}
