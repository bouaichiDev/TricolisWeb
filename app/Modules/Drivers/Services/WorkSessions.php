<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Support\ActivityTypes;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Les services (prise → fin) d'un chauffeur autour d'une période, et le jour où
 * compte chaque chose : un service compte le jour où il commence ; ce qui
 * commence **pendant** un service (pause, attente, prestation) compte le jour de
 * ce service, même après minuit ; le reste, le jour où il commence. Le début
 * d'un service en fait partie, sa fin non ; un service ouvert court jusqu'à
 * maintenant, et contient tout ce qui commence après lui.
 *
 * Les heures sont officielles : un service peut être arrivé bien après sa fin
 * (hors ligne), d'où les bornes larges de la requête, l'officiel tranchant
 * ensuite. L'heure officielle reste dans [réception − `max_offline_days`,
 * réception + `clock_skew_minutes`] (`DriverActivity::timeSource`).
 */
final readonly class WorkSessions
{
    /**
     * @param  Collection<int, DriverActivity>  $sessions  triés par début officiel
     */
    private function __construct(private Collection $sessions, private string $timezone) {}

    public static function around(Driver $driver, CarbonImmutable $start, CarbonImmutable $end, string $timezone): self
    {
        $sessions = DriverActivity::where('organization_id', $driver->organization_id)->where('driver_id', $driver->id)->where('activity_type', ActivityTypes::work())
            ->where('started_at', '<', self::latestReceipt($end))
            ->where(static fn ($query) => $query->whereNull('ended_at')->orWhere('ended_at', '>=', self::earliestReceipt($start)))
            ->get()
            ->filter(static fn (DriverActivity $session): bool => $session->officialStart()->lt($end) && $session->officialEndOrNow()->gte($start))
            ->sortBy(static fn (DriverActivity $session): int => $session->officialStart()->getTimestamp())->values();

        return new self($sessions, $timezone);
    }

    /** La plus ancienne réception d'une activité dont l'heure officielle est à partir de `$at`. */
    public static function earliestReceipt(CarbonInterface $at): CarbonInterface
    {
        return $at->copy()->utc()->subMinutes((int) config('mobile.driver.clock_skew_minutes'));
    }

    /** La plus tardive réception d'une activité dont l'heure officielle est avant `$at`. */
    public static function latestReceipt(CarbonInterface $at): CarbonInterface
    {
        return $at->copy()->utc()->addDays((int) config('mobile.driver.max_offline_days'));
    }

    /** Jusqu'où peut commencer ce qui appartient à la période : sa fin, ou la fin de son dernier service. */
    public function horizon(CarbonImmutable $end): CarbonInterface
    {
        return $this->sessions->reduce(static fn (CarbonInterface $latest, DriverActivity $session): CarbonInterface => $session->officialEndOrNow()->gt($latest) ? $session->officialEndOrNow() : $latest, $end);
    }

    public function dayOfActivity(DriverActivity $activity): string
    {
        return $activity->activity_type === ActivityTypes::work() ? $this->day($activity->officialStart()) : $this->dayOf($activity->officialStart());
    }

    public function dayOf(CarbonInterface $at): string
    {
        $session = $this->containing($at);

        return $this->day($session === null ? $at : $session->officialStart());
    }

    /**
     * Les services qui commencent ce jour, et ce que chacun contient.
     *
     * @param  Collection<int, DriverActivity>  $activities
     * @return Collection<int, Collection<int, DriverActivity>>
     */
    public function ofDay(string $date, Collection $activities): Collection
    {
        return $this->sessions->filter(fn (DriverActivity $session): bool => $this->day($session->officialStart()) === $date)->values()
            ->map(fn (DriverActivity $session): Collection => $activities->filter(fn (DriverActivity $activity): bool => $activity->id === $session->id
                || ($activity->activity_type !== ActivityTypes::work() && $this->containing($activity->officialStart())?->id === $session->id))->values());
    }

    private function containing(CarbonInterface $at): ?DriverActivity
    {
        return $this->sessions->first(static fn (DriverActivity $session): bool => $session->officialStart()->lte($at) && ($session->isOpen() || $at->lt($session->officialEndOrNow())));
    }

    private function day(CarbonInterface $at): string
    {
        return $at->copy()->setTimezone($this->timezone)->toDateString();
    }
}
