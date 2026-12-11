<?php

declare(strict_types=1);

namespace App\Modules\Packages\Exceptions;

use App\Modules\Packages\Models\Package;
use RuntimeException;

/**
 * Le colis a été rangé ailleurs depuis que l'agent l'a vu : son rangement ne
 * l'écrase pas. L'appareil montre l'emplacement actuel ; l'agent décide.
 */
final class PackageLocationConflict extends RuntimeException
{
    public function __construct(public readonly Package $current)
    {
        parent::__construct('Ce colis a été rangé ailleurs entre-temps.');
    }
}
