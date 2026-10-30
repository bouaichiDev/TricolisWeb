<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Support;

use DateTimeInterface;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Ce qui distingue un jeton mobile des autres jetons : ses capacités.
 *
 * `['mobile', 'device:<id>', 'org:<id>']` — l'appareil et l'organisation sont
 * gravés à la connexion, jamais lus dans un en-tête. Les portails et
 * l'interne ne reconnaissent pas `mobile` ; le mobile ne reconnaît qu'elle.
 */
final class MobileToken
{
    public const string ABILITY = 'mobile';

    public const string NAME = 'mobile';

    private const string DEVICE = 'device:';

    private const string ORGANIZATION = 'org:';

    /**
     * @return list<string>
     */
    public static function abilitiesFor(string $deviceId, string $organizationId): array
    {
        return [self::ABILITY, self::DEVICE.$deviceId, self::ORGANIZATION.$organizationId];
    }

    public static function expiresAt(): ?DateTimeInterface
    {
        $minutes = (int) config('mobile.token_ttl_minutes', 43200);

        return $minutes > 0 ? now()->addMinutes($minutes) : null;
    }

    public static function isMobileToken(mixed $token): bool
    {
        return $token instanceof PersonalAccessToken && in_array(self::ABILITY, (array) $token->abilities, true);
    }

    public static function deviceIdOf(mixed $token): ?string
    {
        return self::valueOf($token, self::DEVICE);
    }

    public static function organizationIdOf(mixed $token): ?string
    {
        return self::valueOf($token, self::ORGANIZATION);
    }

    private static function valueOf(mixed $token, string $prefix): ?string
    {
        if (! self::isMobileToken($token)) {
            return null;
        }

        foreach ((array) $token->abilities as $ability) {
            if (is_string($ability) && str_starts_with($ability, $prefix)) {
                return substr($ability, strlen($prefix));
            }
        }

        return null;
    }
}
