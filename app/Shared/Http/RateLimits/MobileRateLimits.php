<?php

declare(strict_types=1);

namespace App\Shared\Http\RateLimits;

use App\Modules\Mobile\Support\MobileToken;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Débits de l'application mobile, comptés par appareil quand le jeton le
 * dit, par adresse sinon. La synchronisation a son propre compteur : un
 * rattrapage après une journée hors ligne ne doit pas bloquer la navigation.
 * Les médias aussi : deux cents photos ne doivent pas bloquer la synchronisation.
 * Les pages du téléchargement initial de même : une centaine pour 50 000 colis.
 * Ces trois-là se comptent aussi par compte (`mobile_security.per_user_per_minute`) :
 * `deviceUid` est choisi par le client, déclarer d'autres appareils ne doit rien ouvrir.
 */
final class MobileRateLimits
{
    public static function register(): void
    {
        RateLimiter::for('mobile-login', static fn (Request $request): Limit => Limit::perMinute(
            Config::integer('mobile.rate_limits.logins_per_minute', 30),
        )->by('mobile-login|'.$request->ip()));

        RateLimiter::for('mobile', static fn (Request $request): Limit => Limit::perMinute(
            Config::integer('mobile.rate_limits.api_per_minute', 300),
        )->by('mobile|'.self::caller($request)));

        RateLimiter::for('mobile-sync', static fn (Request $request): array => self::limits($request, 'sync', 60));
        RateLimiter::for('mobile-bootstrap', static fn (Request $request): array => self::limits($request, 'bootstrap', 240));
        RateLimiter::for('mobile-media', static fn (Request $request): array => self::limits($request, 'media', 300));
    }

    /**
     * @return list<Limit>
     */
    private static function limits(Request $request, string $name, int $perDevice): array
    {
        return [
            Limit::perMinute(Config::integer("mobile.rate_limits.{$name}_per_minute", $perDevice))->by("mobile-{$name}|".self::caller($request)),
            Limit::perMinute(Config::integer("mobile_security.per_user_per_minute.{$name}", $perDevice * 3))->by("mobile-{$name}-user|".($request->user()?->getAuthIdentifier() ?? $request->ip())),
        ];
    }

    private static function caller(Request $request): string
    {
        return MobileToken::deviceIdOf($request->user()?->currentAccessToken()) ?? (string) $request->ip();
    }
}
