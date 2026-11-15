<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Dashboard;

use App\Modules\Mobile\Sync\DepotTours;
use App\Modules\Tours\Models\Tour;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Préparation et expédition du dépôt : les tournées encore à préparer (fenêtre servie à l'appareil), non parties.
 * Préparation, chargement et départ restent distincts : une préparation terminée n'est pas un chargement, un
 * chargement complet n'est pas un départ (le départ est l'heure réelle posée par le chauffeur).
 */
final readonly class TourStats
{
    public function __construct(private DepotTours $tours) {}

    /** @return array{preparation: array<string, int>, shipping: array<string, int>, alerts: array<string, int>} */
    public function compute(string $organizationId, string $depotId, DashboardPeriod $period): array
    {
        $codes = ['pending' => (string) config('mobile.depot.preparation.pending'), 'ready' => (string) config('mobile.depot.preparation.ready'),
            'loaded' => (string) config('mobile.driver.loading.loaded'), 'missing' => (array) config('depot.dashboard.missing_statuses', ['missing'])];
        $open = $this->tours->preparable(Tour::query(), $organizationId, $depotId)->whereNull('actual_start_at')
            ->with('preparation:id,tour_id,remaining_count')->get(['id', 'planned_start_at']);
        $lines = DB::table('tour_stop_services as planned')->join('tour_stops as stop', 'stop.id', '=', 'planned.tour_stop_id')
            ->join('order_service_packages as line', 'line.order_service_id', '=', 'planned.order_service_id')
            ->where('planned.is_active_assignment', true)->whereIn('stop.tour_id', $open->pluck('id'))->groupBy('stop.tour_id')
            ->selectRaw('stop.tour_id, count(*) as total, sum(line.status = ?) as pending, sum(line.status = ?) as ready, sum(line.status = ?) as loaded', [$codes['pending'], $codes['ready'], $codes['loaded']])
            ->selectRaw('sum(line.status in ('.implode(',', array_fill(0, max(1, count($codes['missing'])), '?')).')) as missing', $codes['missing'] === [] ? [''] : $codes['missing'])
            ->get()->keyBy('tour_id');

        $count = static fn (callable $test): int => $open->filter($test)->count();
        $of = static fn (Tour $tour, string $key): int => (int) ($lines->get($tour->id)?->{$key} ?? 0);
        // Heures prévues rangées en heure murale de l'organisation : on compare à l'heure murale, pas à l'UTC.
        $local = CarbonImmutable::now($period->from->timezone);
        $soon = $local->addHours((int) config('depot.dashboard.departure_alert_hours', 3))->format('Y-m-d H:i:s');
        [$from, $to] = $period->utc();

        return [
            'preparation' => [
                'packagesToPrepare' => $open->sum(fn (Tour $tour): int => $of($tour, 'pending')),
                'packagesPrepared' => $open->sum(fn (Tour $tour): int => $of($tour, 'ready') + $of($tour, 'loaded')),
                'packagesMissing' => $open->sum(fn (Tour $tour): int => $of($tour, 'missing')),
                'toursInPreparation' => $count(fn (Tour $tour): bool => $tour->preparation === null && $of($tour, 'total') > 0),
                'finishedComplete' => $count(fn (Tour $tour): bool => $tour->preparation !== null && $tour->preparation->remaining_count === 0),
                'finishedWithRemaining' => $count(fn (Tour $tour): bool => $tour->preparation !== null && $tour->preparation->remaining_count > 0),
            ],
            'shipping' => [
                'loadingWaiting' => $count(fn (Tour $tour): bool => $of($tour, 'total') > 0 && $of($tour, 'loaded') === 0),
                'loadingInProgress' => $count(fn (Tour $tour): bool => $of($tour, 'loaded') > 0 && $of($tour, 'loaded') < $of($tour, 'total')),
                'loadingDone' => $count(fn (Tour $tour): bool => $of($tour, 'total') > 0 && $of($tour, 'loaded') === $of($tour, 'total')),
                'departures' => Tour::where('organization_id', $organizationId)->where('depot_id', $depotId)->where('actual_start_at', '>=', $from)->where('actual_start_at', '<', $to)->count(),
                'exitsToday' => Tour::where('organization_id', $organizationId)->where('depot_id', $depotId)->whereDate('tour_date', $local->toDateString())->where('status', '<>', 'cancelled')->count(),
            ],
            'alerts' => [
                'incompletePreparations' => $count(fn (Tour $tour): bool => $tour->preparation !== null && $tour->preparation->remaining_count > 0),
                'departuresAtRisk' => $count(fn (Tour $tour): bool => $tour->planned_start_at !== null && $tour->planned_start_at->format('Y-m-d H:i:s') <= $soon
                    && ($of($tour, 'pending') + $of($tour, 'missing')) > 0),
            ],
        ];
    }
}
