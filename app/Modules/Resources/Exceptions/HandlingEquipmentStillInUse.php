<?php

declare(strict_types=1);

namespace App\Modules\Resources\Exceptions;

use RuntimeException;

/**
 * Conflit métier : l'engin est embarqué sur une tournée.
 *
 * Traduite en 409 par le contrôleur, jamais en 500.
 */
final class HandlingEquipmentStillInUse extends RuntimeException
{
    public static function loadedOnTour(): self
    {
        return new self('Cet engin est embarqué sur une tournée.');
    }
}
