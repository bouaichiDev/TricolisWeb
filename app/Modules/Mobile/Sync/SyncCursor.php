<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Config;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Le curseur de synchronisation : opaque pour l'application, une date serveur
 * pour le serveur. Il est reculé à l'émission (`mobile.sync.cursor_overlap_seconds`) :
 * une écriture horodatée avant sa validation ne passe jamais entre deux
 * synchronisations. Le prix est de recevoir parfois deux fois la même entité, sans
 * effet : ce qui est re-servi est son état courant, qui remplace celui de l'appareil.
 * Au-delà de `mobile.sync.max_delta_days`, le delta n'est plus servi : on repart du
 * téléchargement initial, qui balaie ce que le serveur n'a plus.
 *
 * Le jeton de page de ce téléchargement (`next`, relu en `after`) dit où reprendre : un identifiant, rien de plus.
 * Il ne dépend d'aucun état serveur et reste valide d'une requête à l'autre ; illisible, c'est un 422.
 */
final class SyncCursor
{
    private const string PAGE_TOKEN = '/^(?:packages:)?[0-9A-HJKMNP-TV-Z]{26}$|^packages:$/i';

    public static function now(): string
    {
        return self::encode(CarbonImmutable::now()->subSeconds(Config::integer('mobile.sync.cursor_overlap_seconds', 120)));
    }

    public static function isTooOld(CarbonImmutable $since): bool
    {
        return $since->lt(CarbonImmutable::now()->subDays(Config::integer('mobile.sync.max_delta_days', 14)));
    }

    public static function encode(CarbonImmutable $at): string
    {
        return rtrim(strtr(base64_encode((string) json_encode(['t' => $at->format('Y-m-d\TH:i:s.uP')])), '+/', '-_'), '=');
    }

    /**
     * Un jeton tel que le serveur les émet : l'identifiant de la dernière ligne servie, précédé de `packages:` pour les
     * colis (`DepotFeed`). Un périmètre sans pages (`$paged` faux) n'en a aucun.
     */
    public static function pageToken(mixed $after, bool $paged): ?string
    {
        if ($after === null) {
            return null;
        }
        if ($paged && is_string($after) && preg_match(self::PAGE_TOKEN, $after) === 1) {
            return $after;
        }

        throw ValidationException::withMessages(['after' => ['Jeton de page illisible : refaites un téléchargement initial.']]);
    }

    public static function decode(string $cursor): CarbonImmutable
    {
        try {
            $data = json_decode((string) base64_decode(strtr($cursor, '-_', '+/'), true), true, 4, JSON_THROW_ON_ERROR);

            return CarbonImmutable::parse((string) $data['t']);
        } catch (Throwable) {
            throw ValidationException::withMessages(['since' => ['Curseur de synchronisation illisible : refaites un téléchargement initial.']]);
        }
    }
}
