<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use Illuminate\Validation\ValidationException;

/**
 * Contrôle d'un horaire hebdomadaire : plages valides et sans chevauchement.
 *
 * Une plage qui passe minuit occupe la fin de son jour (début → 24:00) et le
 * début du lendemain (00:00 → fin) ; le dimanche déborde sur le lundi.
 * Les bornes qui se touchent (12:00 et 12:00) ne se chevauchent pas.
 */
final class WorkSlots
{
    private const array DAYS = [1 => 'lundi', 2 => 'mardi', 3 => 'mercredi', 4 => 'jeudi', 5 => 'vendredi', 6 => 'samedi', 7 => 'dimanche'];

    private const string TIME = '/^([01]\d|2[0-3]):[0-5]\d$/';

    /**
     * Premier défaut des plages, ou null si elles sont valides.
     *
     * @param  mixed  $slots  attendu : `list<array{weekday: int, startsAt: string, endsAt: string}>`
     */
    public static function firstError(mixed $slots): ?string
    {
        if (! is_array($slots)) {
            return 'Les plages horaires sont invalides.';
        }

        /** @var array<int, list<array{0: int, 1: int}>> $byDay */
        $byDay = [];

        foreach ($slots as $slot) {
            if (! is_array($slot) || ! self::wellFormed($slot)) {
                return 'Chaque plage demande un jour (1 à 7) et des heures au format HH:MM.';
            }
            $day = (int) $slot['weekday'];
            $start = self::minutes($slot['startsAt']);
            $end = self::minutes($slot['endsAt']);

            if ($start === $end) {
                return 'Une plage du '.self::DAYS[$day].' ne peut pas commencer et finir à la même heure.';
            }

            $conflict = $end > $start
                ? self::place($byDay, $day, $start, $end)
                : (self::place($byDay, $day, $start, 1440) ?? self::place($byDay, $day % 7 + 1, 0, $end));

            if ($conflict !== null) {
                return 'Les plages du '.self::DAYS[$conflict].' se chevauchent.';
            }
        }

        return null;
    }

    /**
     * @param  list<array{weekday: int, startsAt: string, endsAt: string}>  $slots
     *
     * @throws ValidationException 422 sur `slots`
     */
    public static function assertValid(array $slots): void
    {
        $error = self::firstError($slots);

        if ($error !== null) {
            throw ValidationException::withMessages(['slots' => [$error]]);
        }
    }

    /** @param  array<mixed>  $slot */
    private static function wellFormed(array $slot): bool
    {
        return isset($slot['weekday'], $slot['startsAt'], $slot['endsAt'])
            && is_int($slot['weekday']) && $slot['weekday'] >= 1 && $slot['weekday'] <= 7
            && is_string($slot['startsAt']) && preg_match(self::TIME, $slot['startsAt']) === 1
            && is_string($slot['endsAt']) && preg_match(self::TIME, $slot['endsAt']) === 1;
    }

    /**
     * Pose un intervalle ; renvoie le jour en conflit s'il en chevauche un autre.
     *
     * @param  array<int, list<array{0: int, 1: int}>>  $byDay
     */
    private static function place(array &$byDay, int $day, int $start, int $end): ?int
    {
        foreach ($byDay[$day] ?? [] as [$otherStart, $otherEnd]) {
            if ($start < $otherEnd && $otherStart < $end) {
                return $day;
            }
        }
        $byDay[$day][] = [$start, $end];

        return null;
    }

    private static function minutes(string $hm): int
    {
        [$hours, $minutes] = array_map('intval', explode(':', $hm));

        return $hours * 60 + $minutes;
    }
}
