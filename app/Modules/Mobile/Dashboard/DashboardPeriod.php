<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Dashboard;

use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/**
 * La période d'un flux du tableau de bord, en jours civils du fuseau de l'organisation : aujourd'hui, hier,
 * 7 derniers jours (aujourd'hui compris) ou une plage `from`–`to` (31 jours au plus). Bornes [début, fin[.
 */
final readonly class DashboardPeriod
{
    public const array KINDS = ['today', 'yesterday', '7d', 'custom'];

    public function __construct(public string $kind, public CarbonImmutable $from, public CarbonImmutable $to) {}

    public static function of(string $kind, string $timezone, ?string $from = null, ?string $to = null): self
    {
        $today = CarbonImmutable::now($timezone)->startOfDay();

        return match ($kind) {
            'today' => new self($kind, $today, $today->addDay()),
            'yesterday' => new self($kind, $today->subDay(), $today),
            '7d' => new self($kind, $today->subDays(6), $today->addDay()),
            'custom' => self::custom($timezone, $from, $to),
            default => throw ValidationException::withMessages(['period' => ['Période inconnue.']]),
        };
    }

    private static function custom(string $timezone, ?string $from, ?string $to): self
    {
        $start = $from === null ? null : CarbonImmutable::parse($from, $timezone)->startOfDay();
        $end = $to === null ? null : CarbonImmutable::parse($to, $timezone)->startOfDay()->addDay();

        if ($start === null || $end === null || $end <= $start || $start->diffInDays($end) > 31) {
            throw ValidationException::withMessages(['period' => ['Plage invalide : du … au …, 31 jours au plus.']]);
        }

        return new self('custom', $start, $end);
    }

    /** Les bornes en UTC, pour comparer aux colonnes `datetime` rangées en UTC. @return array{0: string, 1: string} */
    public function utc(): array
    {
        return [$this->from->utc()->toDateTimeString(), $this->to->utc()->toDateTimeString()];
    }

    /** @return array{kind: string, from: string, to: string} */
    public function toArray(): array
    {
        return ['kind' => $this->kind, 'from' => $this->from->toIso8601String(), 'to' => $this->to->toIso8601String()];
    }
}
