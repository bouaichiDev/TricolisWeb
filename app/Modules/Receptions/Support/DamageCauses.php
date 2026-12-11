<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Support;

use Illuminate\Validation\Rule;

/**
 * Les causes codées d'un dommage constaté à la réception (`receptions.damage_causes`) :
 * aucune n'est écrite en dur dans la logique. Servies à l'application
 * (`settings.receptions.damageCauses`), choisies au constat « endommagé ».
 */
final class DamageCauses
{
    /** @return list<string> */
    public static function codes(): array
    {
        return array_keys((array) config('receptions.damage_causes'));
    }

    public static function known(string $code): bool
    {
        return in_array($code, self::codes(), true);
    }

    public static function label(string $code): string
    {
        return (string) (config("receptions.damage_causes.{$code}") ?? $code);
    }

    /** Une cause qui ne dit pas assez à elle seule (« Autre ») : le commentaire est obligatoire. */
    public static function requiresComment(string $code): bool
    {
        return in_array($code, (array) config('receptions.damage_causes_requiring_comment'), true);
    }

    /**
     * Les règles du champ `causeCode` : un code du référentiel, obligatoire pour un colis
     * endommagé quand l'appelant l'exige (l'application ; le back-office ne la propose pas encore).
     *
     * @return list<mixed>
     */
    public static function rules(bool $requiredWhenDamaged): array
    {
        return [...($requiredWhenDamaged ? ['required_if:condition,damaged'] : []), 'nullable', 'string', Rule::in(self::codes())];
    }

    /**
     * Ce que l'application met en cache : code, libellé, commentaire exigé.
     *
     * @return list<array{code: string, label: string, requiresComment: bool}>
     */
    public static function settings(): array
    {
        return array_map(static fn (string $code): array => [
            'code' => $code, 'label' => self::label($code), 'requiresComment' => self::requiresComment($code),
        ], self::codes());
    }
}
