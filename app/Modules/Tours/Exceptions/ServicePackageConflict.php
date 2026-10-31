<?php

declare(strict_types=1);

namespace App\Modules\Tours\Exceptions;

use App\Modules\Orders\Models\OrderServicePackage;
use RuntimeException;

/**
 * La préparation du colis a changé depuis que l'agent l'a vue (un autre agent
 * l'a préparé) : la sienne ne l'écrase pas. L'appareil montre l'état actuel.
 */
final class ServicePackageConflict extends RuntimeException
{
    public function __construct(public readonly OrderServicePackage $current, string $message = 'Ce colis a déjà été préparé par un autre agent.')
    {
        parent::__construct($message);
    }
}
