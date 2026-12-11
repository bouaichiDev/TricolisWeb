<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

/** Montants en bcmath : échelle 4 en interne, rendu à 2 décimales arrondies « demi supérieur » (bcmath tronque). */
final class CostMoney
{
    public const int SCALE = 4;

    /** Arrondit à 2 décimales, le demi s’éloignant de zéro. */
    public static function render(string $value): string
    {
        $half = bccomp($value, '0', self::SCALE) < 0 ? '-0.005' : '0.005';
        $rounded = bcadd(bcadd($value, $half, 3), '0', 2);

        return $rounded === '-0.00' ? '0.00' : $rounded;
    }

    /** Taux d’une ligne, à 4 décimales comme le coût saisi : arrondi à 2, quantité × taux ≠ montant. */
    public static function rate(string $value): string
    {
        return bcadd($value, '0', self::SCALE);
    }
}
