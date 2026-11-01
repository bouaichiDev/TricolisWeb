<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Exceptions;

use RuntimeException;

/** Le geste ne s'applique pas à l'état actuel de l'anomalie : 409, jamais d'écrasement. */
final class PackageAnomalyConflict extends RuntimeException
{
    public static function alreadyOpen(): self
    {
        return new self('Une anomalie de ce type est déjà ouverte pour ce colis.');
    }

    public static function alreadyResolved(): self
    {
        return new self('Cette anomalie est résolue : sa décision est définitive.');
    }

    public static function stale(): self
    {
        return new self('Cette anomalie a changé entre-temps : relisez-la avant de décider.');
    }

    public static function delivered(): self
    {
        return new self('Ce colis a été livré : il ne se régularise pas, confirmez-le retrouvé.');
    }

    public static function notRegularized(): self
    {
        return new self('Seul un colis régularisé, encore retenu, peut réapparaître.');
    }

    public static function notAllowed(): self
    {
        return new self('Ce geste n’est pas possible dans l’état actuel de l’anomalie.');
    }
}
