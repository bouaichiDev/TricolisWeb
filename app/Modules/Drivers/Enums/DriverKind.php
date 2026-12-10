<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Enums;

/**
 * Rôle d'une personne dans une équipe de tournée.
 *
 * Un aide-chauffeur est une fiche `drivers` comme une autre (compte, code,
 * statut), mais il ne conduit pas : il ne peut pas être le chauffeur principal.
 */
enum DriverKind: string
{
    case Driver = 'driver';
    case Helper = 'helper';
}
