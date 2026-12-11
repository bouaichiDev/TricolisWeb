<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Enums;

/** Le colis est-il physiquement là ? Indépendant de son état. */
enum ReceptionPresence: string
{
    case EXPECTED = 'expected';
    case RECEIVED = 'received';
    case MISSING = 'missing';
}
