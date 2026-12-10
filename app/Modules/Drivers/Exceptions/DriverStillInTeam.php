<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Exceptions;

use RuntimeException;

/**
 * Conflit métier : la personne fait partie d'une équipe.
 *
 * Traduite en 409 par le contrôleur, jamais en 500.
 */
final class DriverStillInTeam extends RuntimeException
{
    public static function inTeam(string $teamCode): self
    {
        return new self("Cette personne fait partie de l’équipe {$teamCode}.");
    }
}
