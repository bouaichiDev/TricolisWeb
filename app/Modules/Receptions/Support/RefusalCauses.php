<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Support;

/**
 * Les motifs codés d'un refus en réception (`receptions.refusal_causes`), vides tant que
 * le métier ne les a pas fournis : la liste AppIndoor (`TypeItems_List`, « refus ») n'a pas
 * été transmise, aucune n'est inventée. Le motif écrit est toujours exigé ; le code, quand
 * la liste est remplie.
 */
final class RefusalCauses
{
    /** @return list<string> */
    public static function codes(): array
    {
        return array_keys((array) config('receptions.refusal_causes'));
    }

    public static function known(string $code): bool
    {
        return in_array($code, self::codes(), true);
    }

    public static function label(string $code): string
    {
        return (string) (config("receptions.refusal_causes.{$code}") ?? $code);
    }

    /** @return list<mixed> */
    public static function rules(): array
    {
        return [...(self::codes() === [] ? [] : ['required_if:condition,refused']), 'nullable', 'string'];
    }

    /** @return list<array{code: string, label: string}> */
    public static function settings(): array
    {
        return array_map(static fn (string $code): array => ['code' => $code, 'label' => self::label($code)], self::codes());
    }
}
