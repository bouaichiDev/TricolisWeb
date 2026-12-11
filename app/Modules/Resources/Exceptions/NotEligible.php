<?php

declare(strict_types=1);

namespace App\Modules\Resources\Exceptions;

use App\Modules\Resources\DTOs\EligibilityResult;
use Illuminate\Validation\ValidationException;

/**
 * La tournée, telle qu'elle serait après la modification, ne réunit pas les
 * aptitudes exigées : 422 sur le champ modifié. Levée dans la transaction de
 * l'Action, elle l'annule.
 */
final class NotEligible extends ValidationException
{
    public static function on(string $field, EligibilityResult $result): self
    {
        return self::withMessages([$field => $result->messages]);
    }

    /** Lève l'exception si le verdict est négatif. */
    public static function unless(EligibilityResult $result, string $field): void
    {
        if (! $result->ok) {
            throw self::on($field, $result);
        }
    }
}
