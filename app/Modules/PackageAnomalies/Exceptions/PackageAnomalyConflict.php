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

    public static function alreadyRegularized(): self
    {
        return new self('Ce colis a déjà une correction en cours sur cet article : il ne se compte qu’une fois.');
    }

    public static function notFoundYet(): self
    {
        return new self('Seul un colis confirmé retrouvé se réintègre : confirmez-le d’abord.');
    }

    public static function stillHeld(): self
    {
        return new self('Ce colis est encore retenu : confirmez-le retrouvé avant de le réintégrer.');
    }

    public static function nothingToReintegrate(): self
    {
        return new self('Aucune correction approuvée à réintégrer pour ce colis.');
    }

    public static function coveredByOrder(): self
    {
        return new self('La commande de ce colis a été confirmée depuis la correction : celle-ci tient lieu de sortie de stock, rien ne se réintègre.');
    }

    public static function alreadyReintegrated(): self
    {
        return new self('Cette correction a déjà été réintégrée.');
    }

    public static function notAllowed(): self
    {
        return new self('Ce geste n’est pas possible dans l’état actuel de l’anomalie.');
    }
}
