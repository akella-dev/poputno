<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Admin\Totp;
use PHPUnit\Framework\TestCase;

final class TotpTest extends TestCase
{
    /** Ключ из приложения RFC 6238: «12345678901234567890» в base32. */
    private const string RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

    public function testMatchesReferenceVectors(): void
    {
        // Значения из RFC 6238 (SHA-1), усечённые до шести цифр.
        self::assertSame('287082', Totp::at(self::RFC_SECRET, intdiv(59, 30)));
        self::assertSame('081804', Totp::at(self::RFC_SECRET, intdiv(1111111109, 30)));
        self::assertSame('005924', Totp::at(self::RFC_SECRET, intdiv(1234567890, 30)));
        self::assertSame('279037', Totp::at(self::RFC_SECRET, intdiv(2000000000, 30)));
    }

    public function testAcceptsCurrentAndNeighbourWindows(): void
    {
        $now = 1_700_000_000;
        $counter = intdiv($now, 30);

        self::assertTrue(Totp::verify(self::RFC_SECRET, Totp::at(self::RFC_SECRET, $counter), $now));
        // Часы телефона отстают или спешат на окно — код всё ещё годится.
        self::assertTrue(Totp::verify(self::RFC_SECRET, Totp::at(self::RFC_SECRET, $counter - 1), $now));
        self::assertTrue(Totp::verify(self::RFC_SECRET, Totp::at(self::RFC_SECRET, $counter + 1), $now));
    }

    public function testRejectsStaleAndMalformedCodes(): void
    {
        $now = 1_700_000_000;
        $counter = intdiv($now, 30);

        self::assertFalse(Totp::verify(self::RFC_SECRET, Totp::at(self::RFC_SECRET, $counter - 3), $now));
        self::assertFalse(Totp::verify(self::RFC_SECRET, '', $now));
        self::assertFalse(Totp::verify(self::RFC_SECRET, '12345', $now));
        self::assertFalse(Totp::verify(self::RFC_SECRET, 'abcdef', $now));
    }

    public function testSecretIsBase32OfFullLength(): void
    {
        $secret = Totp::secret();

        self::assertSame(32, strlen($secret));
        self::assertMatchesRegularExpression('/^[A-Z2-7]+$/', $secret);
        self::assertNotSame($secret, Totp::secret());
    }

    public function testUriCarriesAccountAndIssuer(): void
    {
        $uri = Totp::uri(self::RFC_SECRET, 'admin@poputno.local', 'Попутно');

        self::assertStringContainsString('secret=' . self::RFC_SECRET, $uri);
        self::assertStringContainsString(rawurlencode('admin@poputno.local'), $uri);
        self::assertStringContainsString('period=30', $uri);
    }
}
