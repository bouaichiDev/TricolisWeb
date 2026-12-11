<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Exceptions;

use RuntimeException;

/**
 * Conflit métier : la personne fait partie de l'équipage d'une tournée.
 *
 * Traduite en 409 par le contrôleur, jamais en 500 (`tour_crew_members.driver_id` est en RESTRICT).
 */
final class DriverStillInTourCrew extends RuntimeException
{
    public static function inTour(string $tourNumber): self
    {
        return new self("Cette personne fait partie de l’équipage de la tournée {$tourNumber}.");
    }
}
