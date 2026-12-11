<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Support;

/**
 * Les codes des exceptions de réception, lus en configuration (`receptions.exceptions`) :
 * aucun n'est écrit en dur dans la logique.
 */
final class ExceptionCodes
{
    public static function open(): string
    {
        return (string) config('receptions.exceptions.statuses.open');
    }

    /** @return list<string> */
    public static function outcomes(): array
    {
        return array_keys((array) config('receptions.exceptions.outcomes'));
    }

    /** Le statut que pose une issue de traitement. */
    public static function statusFor(string $outcome): string
    {
        $role = (string) config("receptions.exceptions.outcomes.{$outcome}.status");

        return (string) config("receptions.exceptions.statuses.{$role}");
    }
}
