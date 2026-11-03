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
 */
final class SyncCursor
{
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
