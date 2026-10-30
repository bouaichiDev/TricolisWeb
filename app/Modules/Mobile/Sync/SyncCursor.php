<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Le curseur de synchronisation : opaque pour l'application, une date serveur
 * pour le serveur. Il est reculé de quelques secondes à l'émission : une
 * écriture validée juste avant ne passe jamais entre deux synchronisations ;
 * le prix est de recevoir parfois deux fois la même entité, sans effet.
 */
final class SyncCursor
{
    private const int OVERLAP_SECONDS = 5;

    public static function now(): string
    {
        return self::encode(CarbonImmutable::now()->subSeconds(self::OVERLAP_SECONDS));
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
