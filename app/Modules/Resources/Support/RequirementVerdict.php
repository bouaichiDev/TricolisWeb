<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Resources\Models\ResourceQualification;
use Carbon\CarbonInterface;

/**
 * Juge une exigence face aux attributions des porteurs de la tournée.
 *
 * Une attribution la remplit si elle est valide à la date (bornes incluses),
 * de niveau ≥ `minLevel` et de valeur ≥ `minValue`. Sinon le motif le plus
 * précis l'emporte, quel que soit le porteur : niveau ou valeur (une
 * attribution valide mais trop faible), puis expirée (une attribution finie
 * avant la date), puis absente (aucune, ou seulement des attributions qui
 * commencent après la date).
 */
final class RequirementVerdict
{
    /**
     * `null` quand l'exigence est remplie, sinon le motif.
     *
     * @param  iterable<ResourceQualification>  $grants  attributions de l'aptitude, déjà limitées aux porteurs
     * @return 'absent'|'level'|'value'|'expired'|null
     */
    public static function reason(?int $minLevel, int|float|string|null $minValue, iterable $grants, CarbonInterface $date): ?string
    {
        $day = $date->toDateString();
        $tooWeak = null;
        $expired = false;

        foreach ($grants as $grant) {
            $from = $grant->valid_from?->toDateString();
            $to = $grant->valid_to?->toDateString();

            if ($to !== null && $to < $day) {
                $expired = true;

                continue;
            }

            if ($from !== null && $from > $day) {
                continue;
            }

            $weakness = self::weakness($grant, $minLevel, $minValue);

            if ($weakness === null) {
                return null;
            }

            $tooWeak ??= $weakness;
        }

        return $tooWeak ?? ($expired ? 'expired' : 'absent');
    }

    /** @return 'level'|'value'|null */
    private static function weakness(ResourceQualification $grant, ?int $minLevel, int|float|string|null $minValue): ?string
    {
        if ($minLevel !== null && ($grant->level ?? 0) < $minLevel) {
            return 'level';
        }

        if ($minValue !== null && ($grant->value === null || (float) $grant->value < (float) $minValue)) {
            return 'value';
        }

        return null;
    }
}
