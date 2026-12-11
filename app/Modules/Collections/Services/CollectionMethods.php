<?php

declare(strict_types=1);

namespace App\Modules\Collections\Services;

use App\Modules\Organizations\Models\Organization;

/**
 * Les moyens d'encaissement d'une organisation : ceux de `mobile.driver.collection.methods`, ou la part qu'en garde
 * `organizations.settings.collections.methods` (liste de codes). Un code inconnu de la configuration y est ignoré :
 * une organisation restreint, elle n'invente pas de moyen. Une liste vide ou illisible retombe sur la configuration.
 */
final class CollectionMethods
{
    public const string SETTING_PATH = 'collections.methods';

    /**
     * @return array<string, string> code => libellé, dans l'ordre de la configuration
     */
    public static function for(?string $organizationId): array
    {
        $all = array_map('strval', (array) config('mobile.driver.collection.methods'));
        $settings = $organizationId === null ? null : Organization::whereKey($organizationId)->value('settings');
        $settings = is_string($settings) ? json_decode($settings, true) : $settings;
        $kept = data_get(is_array($settings) ? $settings : [], self::SETTING_PATH);

        if (! is_array($kept) || $kept === []) {
            return $all;
        }
        $restricted = array_intersect_key($all, array_flip(array_filter($kept, 'is_string')));

        return $restricted === [] ? $all : $restricted;
    }

    /** Le libellé d'un moyen, même retiré depuis : une déclaration passée garde le sien. */
    public static function label(string $code): string
    {
        return (string) (config("mobile.driver.collection.methods.{$code}") ?? $code);
    }
}
