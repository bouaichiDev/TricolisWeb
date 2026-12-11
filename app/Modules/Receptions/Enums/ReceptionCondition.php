<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Enums;

/**
 * L'état constaté d'un colis : un colis endommagé peut tout de même être reçu. Refusé : présenté
 * au dépôt mais non accepté (il repart) ; il n'entre pas au dépôt et ne se range pas.
 */
enum ReceptionCondition: string
{
    case UNKNOWN = 'unknown';
    case INTACT = 'intact';
    case DAMAGED = 'damaged';
    case REFUSED = 'refused';
}
