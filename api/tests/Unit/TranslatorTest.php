<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\I18n\Latin;
use App\I18n\Message;
use App\I18n\Translator;
use PHPUnit\Framework\TestCase;

final class TranslatorTest extends TestCase
{
    private const string LANG = __DIR__ . '/../../lang';

    public function testCatalogsHaveSameKeys(): void
    {
        $ru = require self::LANG . '/ru.php';
        $en = require self::LANG . '/en.php';
        self::assertSame(array_keys($ru), array_keys($en), 'каждый текст API — на обоих языках');
    }

    public function testNegotiatesFirstSupportedLanguage(): void
    {
        self::assertSame('en', Translator::negotiate('en-GB,en;q=0.9,ru;q=0.8'));
        self::assertSame('ru', Translator::negotiate('de-DE, ru;q=0.5'));
        self::assertNull(Translator::negotiate('de-DE,fr'));
        self::assertNull(Translator::negotiate(''));
    }

    public function testRussianPluralsFollowIcuRules(): void
    {
        $t = new Translator(self::LANG);
        self::assertSame('Минимум 1 символ', $t->t('input.min_length', ['min' => 1]));
        self::assertSame('Минимум 3 символа', $t->t('input.min_length', ['min' => 3]));
        self::assertSame('Минимум 8 символов', $t->t('input.min_length', ['min' => 8]));
        self::assertSame('At least 8 characters', $t->t('input.min_length', ['min' => 8], 'en'));
    }

    public function testRequestLocaleAndMessages(): void
    {
        $t = new Translator(self::LANG);
        $t->setLocale('en');
        self::assertSame('Trip not found', $t->t('error.not_found.trip'));
        self::assertSame('Поездка не найдена', $t->message(new Message('error.not_found.trip'), 'ru'));
        $t->setLocale('de');
        self::assertSame('ru', $t->locale(), 'неизвестный язык — русский');
    }

    public function testUnknownKeyIsReturnedAsIs(): void
    {
        self::assertSame('no.such.key', (new Translator(self::LANG))->t('no.such.key'));
    }

    public function testLocalizedPaths(): void
    {
        self::assertSame('/share/abc', Translator::path('/share/abc', 'ru'));
        self::assertSame('/en/share/abc', Translator::path('/share/abc', 'en'));
    }

    public function testPassportTransliteration(): void
    {
        self::assertSame('Shchelkovo', Latin::transliterate('Щёлково'));
        self::assertSame('Tver', Latin::transliterate('Тверь'));
        self::assertSame('Iurev-Polskii', Latin::transliterate('Юрьев-Польский'));
        self::assertSame('Veliky Novgorod', Latin::transliterate('Veliky Novgorod'), 'латиница не трогается');
    }
}
