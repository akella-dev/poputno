<?php

declare(strict_types=1);

namespace App\Infrastructure;

use GdImage;

/**
 * Работа с присланными картинками: фото профиля и вложения в переписке.
 *
 * Общее правило — файл никогда не отдаётся обратно таким, каким пришёл:
 * декодируем, поворачиваем по EXIF (снимок с телефона лежит боком),
 * пережимаем в WebP. Так теряются метаданные (геометка в снимке — это адрес
 * дома) и «полиглоты» — файлы, которые одновременно картинка и что-то
 * исполняемое.
 */
final readonly class Images
{
    public const array TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    /** 8000×8000 — это уже 256 МБ в памяти, поэтому размер проверяем до распаковки. */
    private const int MAX_SIDE = 8000;

    /**
     * @param list<string> $types допустимые MIME
     * @throws ImageException
     */
    public static function decode(string $bytes, int $minSide = 1, array $types = self::TYPES): GdImage
    {
        // Тип и размер — по содержимому, не по имени файла и не по Content-Type.
        $info = @getimagesizefromstring($bytes);
        if ($info === false || !in_array($info['mime'], $types, true)) {
            throw new ImageException('bad_type');
        }
        if ($info[0] < $minSide || $info[1] < $minSide || $info[0] > self::MAX_SIDE || $info[1] > self::MAX_SIDE) {
            throw new ImageException('bad_size');
        }
        $image = @imagecreatefromstring($bytes);
        if ($image === false) {
            throw new ImageException('bad_type');
        }

        return $info['mime'] === 'image/jpeg' ? self::orient($image, $bytes) : $image;
    }

    /** Уменьшение до стороны `$max` с сохранением пропорций; мелкое не растягиваем. */
    public static function fit(GdImage $image, int $max): GdImage
    {
        $side = max(imagesx($image), imagesy($image));
        if ($side <= $max) {
            return $image;
        }
        $scaled = imagescale($image, (int) round(imagesx($image) * $max / $side), -1, IMG_BICUBIC);

        return $scaled === false ? $image : $scaled;
    }

    /** Квадрат по центру, уменьшенный до `$size`; прозрачность PNG/WebP сохраняется. */
    public static function square(GdImage $image, int $size): GdImage
    {
        $w = imagesx($image);
        $h = imagesy($image);
        $side = min($w, $h);
        $out = imagecreatetruecolor($size, $size);
        if ($out === false) {
            throw new \RuntimeException('Не удалось обработать фото');
        }
        imagealphablending($out, false);
        imagesavealpha($out, true);
        imagefill($out, 0, 0, (int) imagecolorallocatealpha($out, 0, 0, 0, 127));
        imagecopyresampled($out, $image, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), $size, $size, $side, $side);

        return $out;
    }

    public static function webp(GdImage $image, string $file, int $quality = 82): void
    {
        imagealphablending($image, false);
        imagesavealpha($image, true);
        if (!imagewebp($image, $file, $quality)) {
            throw new \RuntimeException('Не удалось сохранить фото');
        }
    }

    /** Телефон пишет снимок «боком» и ставит флаг поворота в EXIF — применяем его. */
    private static function orient(GdImage $image, string $bytes): GdImage
    {
        $exif = @exif_read_data('data://image/jpeg;base64,' . base64_encode($bytes));
        $angle = match ((int) ($exif['Orientation'] ?? 1)) {
            3 => 180,
            6 => -90,
            8 => 90,
            default => 0,
        };
        if ($angle === 0) {
            return $image;
        }
        $rotated = imagerotate($image, $angle, 0);

        return $rotated === false ? $image : $rotated;
    }
}
