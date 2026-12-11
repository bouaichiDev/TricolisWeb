<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Exceptions;

use RuntimeException;

/**
 * Conflit métier : la remorque est attelée à une tournée.
 *
 * Traduite en 409 par le contrôleur, jamais en 500.
 */
final class TrailerStillInUse extends RuntimeException
{
    public static function usedByTour(): self
    {
        return new self('Cette remorque est attelée à une tournée.');
    }
}
