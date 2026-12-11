<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Support;

/**
 * Les types d'activité du chauffeur, lus en configuration
 * (`mobile.driver.activities`) — jamais écrits en dur.
 *
 * Deux activités « se gênent » quand elles sont du même type (deux services,
 * deux pauses), ou toutes deux exclusives (une pause pendant une attente) :
 * celles-là ne s'ouvrent pas ensemble et ne se chevauchent pas. Une pause
 * pendant le service est normale.
 */
final class ActivityTypes
{
    /** @return list<string> */
    public static function codes(): array
    {
        return array_keys((array) config('mobile.driver.activities'));
    }

    /** @return list<string> */
    public static function exclusive(): array
    {
        return array_values((array) config('mobile.driver.exclusive_activities'));
    }

    public static function conflict(string $one, string $other): bool
    {
        return $one === $other || (in_array($one, self::exclusive(), true) && in_array($other, self::exclusive(), true));
    }

    /** @return list<string> les types qui se gênent avec celui-ci (lui compris). */
    public static function conflicting(string $type): array
    {
        return array_values(array_filter(self::codes(), static fn (string $code): bool => self::conflict($type, $code)));
    }

    public static function work(): string
    {
        return (string) config('mobile.driver.work_activity');
    }

    public static function break(): string
    {
        return (string) config('mobile.driver.break_activity');
    }

    public static function label(string $type): string
    {
        return (string) (config('mobile.driver.activities')[$type] ?? $type);
    }

    /**
     * Les types servis à l'application (référentiels).
     *
     * `role` dit lequel est le service et lequel est la pause (`work_activity`,
     * `break_activity`) : l'application n'a pas à le déduire de l'ordre.
     *
     * @return list<array{code: string, label: string, exclusive: bool, role: string|null}>
     */
    public static function settings(): array
    {
        return array_map(static fn (string $code): array => [
            'code' => $code, 'label' => self::label($code), 'exclusive' => in_array($code, self::exclusive(), true),
            'role' => match ($code) {
                self::work() => 'work',
                self::break() => 'break',
                default => null,
            },
        ], self::codes());
    }
}
