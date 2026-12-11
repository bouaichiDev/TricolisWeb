<?php

declare(strict_types=1);

namespace App\Modules\Statuses\Services;

use App\Modules\Statuses\Models\Status;

/**
 * Le libellé d'un code de statut, lu dans le référentiel et gardé pour la
 * requête : une liste de cinquante lignes ne relit pas cinquante fois la
 * table. Un code absent du référentiel s'affiche tel quel.
 */
final class StatusLabels
{
    /** @var array<string, array<string, string>> */
    private array $bySource = [];

    public function label(string $source, ?string $code): ?string
    {
        if ($code === null) {
            return null;
        }

        $this->bySource[$source] ??= Status::where('source', $source)->pluck('label', 'code')->all();

        return $this->bySource[$source][$code] ?? $code;
    }
}
