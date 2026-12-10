<?php

declare(strict_types=1);

namespace App\Modules\Resources\Exceptions;

use RuntimeException;

/** Conflit métier : l'aptitude est attribuée (ou exigée). Traduit en 409 par le contrôleur. */
final class QualificationInUse extends RuntimeException
{
    public static function byGrants(): self
    {
        return new self('Cette aptitude est encore attribuée ou exigée.');
    }

    public static function byRequirements(): self
    {
        return new self('Cette aptitude est encore attribuée ou exigée.');
    }
}
