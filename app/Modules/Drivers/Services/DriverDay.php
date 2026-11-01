<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Support\ActivityTypes;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

/**
 * Les journées d'un chauffeur, au fuseau de son organisation : minutes de
 * chaque type d'activité, minutes de prestations (exécutions chronométrées
 * sur ses tournées), et « conduite et autres », **déduit** : service − pauses
 * et attentes (types exclusifs) − prestations, jamais négatif. Plus la règle
 * de pause (`BreakRule`), service par service : `breakRule` est celle du dernier
 * service du jour, `breakRuleBySession` les donne toutes.
 *
 * Toutes les durées sont officielles ; une activité en cours compte jusqu'à
 * maintenant. Une activité qui passe minuit compte tout entière le jour où elle
 * commence, et ce qui commence pendant un service compte le jour de ce service
 * (`WorkSessions`) : le résumé suit la journée de travail, pas le calendrier.
 * `activities` sont celles que comptent les jours de la période ; chaque jour
 * cite les siennes (`activityIds`), ses pauses courtes (`shortBreakMinutes`) et
 * ses anomalies (`anomalyCount`, `ActivityAnomaly`).
 */
final readonly class DriverDay
{
    /**
     * @return array{activities: Collection<int, DriverActivity>, days: list<array<string, mixed>>}
     */
    public function period(Driver $driver, string $from, string $to): array
    {
        $timezone = (string) (Organization::whereKey($driver->organization_id)->value('timezone') ?? config('app.timezone'));
        $start = CarbonImmutable::parse($from, $timezone)->startOfDay();
        $end = CarbonImmutable::parse($to, $timezone)->addDay()->startOfDay();
        $keys = [];
        for ($date = $start; $date->lt($end); $date = $date->addDay()) {
            $keys[] = $date->toDateString();
        }

        $sessions = WorkSessions::around($driver, $start, $end, $timezone);
        $horizon = $sessions->horizon($end);
        $activities = DriverActivity::with('organization:id,timezone')->where('organization_id', $driver->organization_id)->where('driver_id', $driver->id)
            ->where('started_at', '>=', WorkSessions::earliestReceipt($start))->where('started_at', '<', WorkSessions::latestReceipt($horizon))->get()
            ->filter(static fn (DriverActivity $activity): bool => in_array($sessions->dayOfActivity($activity), $keys, true))
            ->sortBy(static fn (DriverActivity $activity): int => $activity->officialStart()->getTimestamp())->values();
        $services = $this->serviceSeconds($driver, $start, $horizon, $sessions);

        $days = array_map(static fn (string $key): array => self::summary(
            $key, $activities->filter(static fn (DriverActivity $activity): bool => $sessions->dayOfActivity($activity) === $key)->values(), $services[$key] ?? 0, $sessions,
        ), $keys);

        return ['activities' => $activities, 'days' => $days];
    }

    /**
     * @param  Collection<int, DriverActivity>  $activities
     * @return array<string, mixed>
     */
    private static function summary(string $date, Collection $activities, int $serviceSeconds, WorkSessions $sessions): array
    {
        $seconds = array_fill_keys(ActivityTypes::codes(), 0);
        foreach ($activities as $activity) {
            $seconds[$activity->activity_type] = ($seconds[$activity->activity_type] ?? 0) + BreakRule::seconds($activity, null);
        }
        $paused = array_sum(array_intersect_key($seconds, array_flip(ActivityTypes::exclusive())));
        $other = max(0, ($seconds[ActivityTypes::work()] ?? 0) - $paused - $serviceSeconds);
        $rules = $sessions->ofDay($date, $activities)->map(static fn (Collection $session): array => [
            'startedAt' => $session->firstWhere('activity_type', ActivityTypes::work())?->officialStart()->toIso8601String(), ...BreakRule::evaluate($session),
        ])->values()->all();

        return [
            'date' => $date, 'minutes' => array_map(static fn (int $value): int => (int) round($value / 60), $seconds),
            'serviceMinutes' => (int) round($serviceSeconds / 60), 'drivingAndOtherMinutes' => (int) round($other / 60),
            'openActivities' => $activities->filter(static fn (DriverActivity $activity): bool => $activity->isOpen())->count(),
            'shortBreakMinutes' => (int) round(BreakRule::shortBreaks($activities)->sum(static fn (DriverActivity $break): int => BreakRule::seconds($break, null)) / 60),
            'anomalyCount' => $activities->filter(static fn (DriverActivity $activity): bool => ActivityAnomaly::of($activity) !== null)->count(),
            'activityIds' => $activities->pluck('id')->values()->all(),
            'breakRule' => $rules === [] ? BreakRule::evaluate(collect()) : Arr::except(end($rules), 'startedAt'),
            'breakRuleBySession' => $rules,
        ];
    }

    /**
     * Secondes de prestations par jour (celui du service qui les contient), sur
     * les tournées dont il est le chauffeur ; heures officielles de l'exécution
     * (`durationSource`), une prestation en cours comptant jusqu'à maintenant.
     *
     * @return array<string, int>
     */
    private function serviceSeconds(Driver $driver, CarbonImmutable $start, CarbonInterface $horizon, WorkSessions $sessions): array
    {
        $stops = TourStop::select('id')->whereIn('tour_id', Tour::select('id')->where('organization_id', $driver->organization_id)->where('driver_id', $driver->id));
        $seconds = [];
        foreach (self::startedBetween(ServiceExecution::whereIn('tour_stop_id', $stops), $start, $horizon)->get() as $execution) {
            $device = $execution->durationSource() === 'device';
            [$from, $to] = $device ? [$execution->started_at_device, $execution->ended_at_device] : [$execution->started_at, $execution->ended_at ?? now()];
            if ($from->lt($start)) {
                continue;
            }
            $day = $sessions->dayOf($from);
            $seconds[$day] = ($seconds[$day] ?? 0) + max(0, (int) $from->diffInSeconds($to, false));
        }

        return $seconds;
    }

    /**
     * Commencées dans la période, à l'heure de l'appareil ou du serveur : le
     * tri fin se fait ensuite sur l'heure officielle.
     *
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    private static function startedBetween(Builder $query, CarbonInterface $start, CarbonInterface $end): Builder
    {
        [$from, $to] = [$start->copy()->utc(), $end->copy()->utc()];

        return $query->where(static fn (Builder $inner) => $inner->where(static fn (Builder $q) => $q->where('started_at_device', '>=', $from)->where('started_at_device', '<', $to))
            ->orWhere(static fn (Builder $q) => $q->where('started_at', '>=', $from)->where('started_at', '<', $to)));
    }
}
