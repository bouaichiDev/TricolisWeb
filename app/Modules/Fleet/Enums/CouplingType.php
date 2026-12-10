<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Enums;

/**
 * Type d'attelage d'un véhicule.
 */
enum CouplingType: string
{
    case Ball = 'ball';
    case FifthWheel = 'fifth_wheel';
    case Pin = 'pin';
}
