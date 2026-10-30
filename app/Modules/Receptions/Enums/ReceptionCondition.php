<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Enums;

/** L'état constaté d'un colis : un colis endommagé peut tout de même être reçu. */
enum ReceptionCondition: string
{
    case UNKNOWN = 'unknown';
    case INTACT = 'intact';
    case DAMAGED = 'damaged';
}
