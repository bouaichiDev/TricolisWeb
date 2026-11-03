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

        RateLimiter::for('mobile-sync', static fn (Request $request): Limit => Limit::perMinute(
            Config::integer('mobile.rate_limits.sync_per_minute', 60),
        )->by('mobile-sync|'.self::caller($request)));

        RateLimiter::for('mobile-media', static fn (Request $request): Limit => Limit::perMinute(
            Config::integer('mobile.rate_limits.media_per_minute', 300),
        )->by('mobile-media|'.self::caller($request)));
    }

    private static function caller(Request $request): string
    {
        return MobileToken::deviceIdOf($request->user()?->currentAccessToken()) ?? (string) $request->ip();
    }
}
