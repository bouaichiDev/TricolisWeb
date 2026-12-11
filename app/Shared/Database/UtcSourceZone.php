<?php

declare(strict_types=1);

namespace App\Shared\Database;

use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Le fuseau dans lequel l'application écrivait, pour la conversion UTC. L'ancienne configuration ne posait aucun fuseau
 * de session : chaque connexion héritait de `@@global.time_zone`. C'est lui qui dit la vérité, pas une supposition sur
 * `SYSTEM`. `DB_UTC_SOURCE_ZONE` le remplace si le réglage du serveur a changé depuis les écritures.
 */
final class UtcSourceZone
{
    /** Valeurs de `@@global.time_zone` qui valent UTC toute l'année. */
    private const array UTC_ZONES = ['+00:00', '-00:00', 'UTC', 'UCT', 'ETC/UTC', 'ETC/UCT', 'GMT', 'ETC/GMT'];

    /** `@@system_time_zone` n'est qu'une abréviation : « GMT » y est aussi l'hiver de Londres. Seul UTC y vaut UTC. */
    private const array UTC_SYSTEM_ZONES = ['UTC', 'UCT', 'ETC/UTC', 'COORDINATED UNIVERSAL TIME'];

    /**
     * @return string|null le fuseau d'origine, `null` si les valeurs sont déjà en UTC : rien à convertir
     */
    public static function resolve(): ?string
    {
        $row = DB::selectOne('SELECT @@global.time_zone AS global_zone, @@system_time_zone AS system_zone');

        return self::normalize((string) (Config::get('database.utc_conversion_source') ?: $row->global_zone), (string) $row->system_zone);
    }

    public static function normalize(string $zone, string $systemZone): ?string
    {
        $upper = strtoupper(trim($zone));

        if (in_array($upper, self::UTC_ZONES, true) || ($upper === 'SYSTEM' && in_array(strtoupper(trim($systemZone)), self::UTC_SYSTEM_ZONES, true))) {
            return null;
        }

        return $upper === 'SYSTEM' ? 'SYSTEM' : trim($zone);
    }

    /**
     * Un fuseau nommé sans les tables de fuseaux de MySQL fait rendre NULL à `CONVERT_TZ` : continuer effacerait toutes les dates.
     */
    public static function assertConvertible(string $zone): void
    {
        $probe = DB::selectOne("SELECT CONVERT_TZ('2026-07-01 12:00:00', '+00:00', ?) AS converted", [$zone]);

        if ($probe->converted === null) {
            throw new RuntimeException(
                "Conversion UTC refusée : MySQL ne sait pas convertir vers « {$zone} » (fuseau inconnu, ou tables de fuseaux non chargées). Rien n’a été écrit. ".
                'Chargez-les (mysql_tzinfo_to_sql), ou donnez le décalage réel par DB_UTC_SOURCE_ZONE.',
            );
        }
    }
}
