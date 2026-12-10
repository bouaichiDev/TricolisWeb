<?php

declare(strict_types=1);

namespace App\Modules\Resources\Exceptions;

use RuntimeException;

/** Conflit métier : l’unité porte encore des capacités ou des aptitudes. Traduit en 409 par le contrôleur. */
final class MeasurementUnitInUse extends RuntimeException
{
    public static function byCapacities(): self
    {
        return new self('Cette unité est encore utilisée par des capacités.');
    }

    public static function byQualifications(): self
    {
        return new self('Cette unité est encore utilisée par des aptitudes.');
    }
}
