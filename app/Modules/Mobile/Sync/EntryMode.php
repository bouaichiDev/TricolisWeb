<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use Illuminate\Validation\Rule;

/**
 * Comment l'agent a saisi le code d'un constat, d'un rangement ou d'une
 * préparation (`entryMode` : douchette, caméra, clavier ; `mobile.depot.entry_modes`).
 * Facultatif (un appareil plus ancien ne l'envoie pas) ; reporté tel quel à l'audit.
 */
final class EntryMode
{
    /**
     * @return list<mixed>
     */
    public static function rules(): array
    {
        return ['nullable', 'string', Rule::in((array) config('mobile.depot.entry_modes'))];
    }

}
