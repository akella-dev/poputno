<?php

declare(strict_types=1);

namespace App\I18n;

/**
 * Русское название латиницей — для сёл, у которых в OSM нет `name:en`.
 * Схема как в загранпаспорте (ГОСТ Р 52535.1): Щёлково → Shchelkovo,
 * Тверь → Tver. В урезанной сборке ICU (Alpine) нужной схемы нет.
 */
final class Latin
{
    private const array MAP = [
        'а' => 'a', 'б' => 'b', 'в' => 'v', 'г' => 'g', 'д' => 'd', 'е' => 'e', 'ё' => 'e', 'ж' => 'zh',
        'з' => 'z', 'и' => 'i', 'й' => 'i', 'к' => 'k', 'л' => 'l', 'м' => 'm', 'н' => 'n', 'о' => 'o',
        'п' => 'p', 'р' => 'r', 'с' => 's', 'т' => 't', 'у' => 'u', 'ф' => 'f', 'х' => 'kh', 'ц' => 'ts',
        'ч' => 'ch', 'ш' => 'sh', 'щ' => 'shch', 'ъ' => 'ie', 'ы' => 'y', 'ь' => '', 'э' => 'e', 'ю' => 'iu',
        'я' => 'ia',
    ];

    public static function transliterate(string $text): string
    {
        $out = '';
        foreach (mb_str_split($text) as $char) {
            $lower = mb_strtolower($char);
            $latin = self::MAP[$lower] ?? null;
            if ($latin === null) {
                $out .= $char;
            } elseif ($lower !== $char) {
                $out .= ucfirst($latin);
            } else {
                $out .= $latin;
            }
        }

        return $out;
    }
}
