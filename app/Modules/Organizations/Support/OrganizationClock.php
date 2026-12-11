<?php

declare(strict_types=1);

namespace App\Modules\Organizations\Support;

use App\Modules\Organizations\Models\Organization;
use Carbon\CarbonImmutable;
use DateTimeZone;
use Throwable;

/**
 * Le serveur et la base vivent en UTC ; le jour métier est celui de l'organisation : à Casablanca, 00:30 est
 * encore la veille en UTC la plus grande partie de l'année. Un fuseau illisible retombe sur `tricolis.default_timezone`.
 */
final class OrganizationClock
{
    public static function defaultTimezone(): string
    {
        return (string) config('tricolis.default_timezone', 'Africa/Casablanca');
    }

    public static function timezoneOf(?Organization $organization): string
    {
        return self::usable($organization?->timezone);
    }

    public static function timezone(?string $organizationId): string
    {
        return self::usable($organizationId === null ? null : Organization::whereKey($organizationId)->value('timezone'));
    }

    /** La date du jour dans l'organisation, à minuit UTC : à comparer à une colonne `DATE`, jamais à un instant. */
    public static function today(?string $organizationId): CarbonImmutable
    {
        return CarbonImmutable::parse(CarbonImmutable::now(self::timezone($organizationId))->toDateString(), 'UTC');
    }

    /** L'instant où commence ce jour (`YYYY-MM-DD`) dans l'organisation, en UTC : à comparer à un `TIMESTAMP`. */
    public static function dayStart(string $date, ?string $organizationId): CarbonImmutable
    {
        return CarbonImmutable::parse($date, self::timezone($organizationId))->startOfDay()->utc();
    }

    /** L'instant où commence le jour suivant, en UTC : borne haute exclue. */
    public static function dayEnd(string $date, ?string $organizationId): CarbonImmutable
    {
        return CarbonImmutable::parse($date, self::timezone($organizationId))->addDay()->startOfDay()->utc();
    }

    private static function usable(?string $timezone): string
    {
        if ($timezone === null || $timezone === '') {
            return self::defaultTimezone();
        }

        try {
            new DateTimeZone($timezone);

            return $timezone;
        } catch (Throwable) {
            return self::defaultTimezone();
        }
    }
}
