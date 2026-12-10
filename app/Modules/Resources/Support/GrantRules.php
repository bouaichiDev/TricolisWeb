<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\Qualification;
use Illuminate\Validation\ValidationException;

/** Règles d'une attribution au regard de son aptitude : cible, niveau et valeur. */
final class GrantRules
{
    /** La cible de l'aptitude doit correspondre au type de la ressource. */
    public static function assertTarget(Qualification $qualification, ResourceType $type): void
    {
        if (! $qualification->target->acceptsType($type)) {
            throw ValidationException::withMessages([
                'qualificationId' => ['Cette aptitude ne s’applique pas à ce type de ressource.'],
            ]);
        }
    }

    /** Niveau puis valeur : les deux erreurs sont remontées ensemble. */
    public static function assertLevelAndValue(Qualification $qualification, ?int $level, int|float|string|null $value): void
    {
        $errors = [];
        $max = $qualification->max_level;

        if ($max === null && $level !== null) {
            $errors['level'] = ['Cette aptitude n’a pas de niveau.'];
        } elseif ($max !== null && $level === null) {
            $errors['level'] = ['Le niveau est obligatoire pour cette aptitude.'];
        } elseif ($max !== null && ($level < 1 || $level > $max)) {
            $errors['level'] = ["Le niveau doit être compris entre 1 et {$max}."];
        }

        if ($qualification->value_unit_id === null && $value !== null) {
            $errors['value'] = ['Cette aptitude n’a pas de valeur.'];
        } elseif ($qualification->value_unit_id !== null && $value === null) {
            $errors['value'] = ['La valeur est obligatoire pour cette aptitude.'];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }
}
