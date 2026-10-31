<?php

declare(strict_types=1);

namespace App\Modules\Packages\Labels;

use InvalidArgumentException;

/**
 * Code-barres Code 128, jeu B (ASCII imprimable) : ce que lisent les
 * douchettes du dépôt. Rendu en modules (`1` barre, `0` espace), que la
 * vue PDF dessine ; la ZPL laisse l'imprimante le dessiner (`^BC`).
 */
final class Code128
{
    public const int START_B = 104;

    public const int STOP = 106;

    /** Largeurs barre/espace alternées des 107 symboles (norme ISO/IEC 15417). */
    private const array WIDTHS = [
        '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
        '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
        '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
        '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
        '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
        '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
        '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
        '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
        '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
        '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
        '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
    ];

    /** Le code s'imprime-t-il en jeu B (ASCII imprimable, non vide) ? */
    public static function printable(?string $code): bool
    {
        return $code !== null && $code !== '' && preg_match('/^[\x20-\x7E]+$/', $code) === 1;
    }

    /**
     * Départ B, données, somme de contrôle, arrêt.
     *
     * @return list<int>
     */
    public static function symbols(string $code): array
    {
        if (! self::printable($code)) {
            throw new InvalidArgumentException('Code 128 B : caractères ASCII imprimables uniquement.');
        }

        $values = array_map(static fn (string $char): int => ord($char) - 32, str_split($code));
        $sum = self::START_B;
        foreach ($values as $position => $value) {
            $sum += $value * ($position + 1);
        }

        return [self::START_B, ...$values, $sum % 103, self::STOP];
    }

    /** Le code entier en modules, sans zone de silence. */
    public static function modules(string $code): string
    {
        return implode('', array_map(self::pattern(...), self::symbols($code)));
    }

    /** Les modules d'un symbole : onze (treize pour l'arrêt). */
    public static function pattern(int $value): string
    {
        $modules = '';
        foreach (str_split(self::WIDTHS[$value]) as $index => $width) {
            $modules .= str_repeat($index % 2 === 0 ? '1' : '0', (int) $width);
        }

        return $modules;
    }
}
