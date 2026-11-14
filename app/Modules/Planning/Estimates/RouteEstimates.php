<?php

declare(strict_types=1);

namespace App\Modules\Planning\Estimates;

use App\Modules\Planning\Actions\RecalculateTourRoute;
use App\Modules\Planning\Jobs\RecomputeRouteEstimateJob;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Planning\Schedule\ComputedSchedule;
use App\Modules\Planning\Schedule\TourSchedule;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use App\Modules\Planning\TomTom\TomTomAccounts;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Planning\TomTom\TomTomStorageRights;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;

/**
 * L'estimé d'horaire d'une tournée : lecture, calcul, rangement.
 *
 * Lecture ({@see current()}) : un estimé expiré est supprimé, jamais servi (CGU,
 * cache borné) ; un estimé dont l'empreinte ne correspond plus est marqué périmé
 * et un recalcul part en file (différé : plusieurs gestes n'en font qu'un).
 */
final readonly class RouteEstimates
{
    public function __construct(private TourSchedule $schedule, private TourScheduleInputs $inputs) {}

    /**
     * @return array{estimate: ?TourRouteEstimate, stale: bool, queued: bool}
     */
    public function current(Tour $tour, bool $live = false): array
    {
        $row = TourRouteEstimate::where('tour_id', $tour->id)->first();

        if ($row !== null && $row->expired()) {
            $row->delete();
            $row = null;
        }

        $fresh = $row !== null && $row->stale_at === null && hash_equals($row->inputs_hash, $this->inputs->for($tour)->hash());

        if ($fresh) {
            return ['estimate' => $row, 'stale' => false, 'queued' => false];
        }

        if ($row !== null && $row->stale_at === null) {
            $row->forceFill(['stale_at' => now()])->save();
        }

        if ($live) {
            $estimate = $tour->stops()->exists() ? $this->recompute($tour) : null;

            return ['estimate' => $estimate, 'stale' => $estimate === null, 'queued' => false];
        }

        RecomputeRouteEstimateJob::debounced($tour->id);

        return ['estimate' => $row, 'stale' => true, 'queued' => true];
    }

    /** Vrai si l'estimé rangé vaut encore pour l'état courant de la tournée. */
    public function upToDate(Tour $tour): bool
    {
        $row = TourRouteEstimate::where('tour_id', $tour->id)->first();

        return $row !== null && ! $row->expired() && $row->stale_at === null
            && hash_equals($row->inputs_hash, $this->inputs->for($tour)->hash());
    }

    /**
     * Calcule maintenant et range.
     *
     * @throws TomTomFailure fournisseur indisponible, quota, clé
     */
    public function recompute(Tour $tour, bool $persistPeriods = false): TourRouteEstimate
    {
        $computed = $this->schedule->compute($tour);

        return DB::transaction(function () use ($tour, $computed, $persistPeriods): TourRouteEstimate {
            $locked = Tour::query()->lockForUpdate()->findOrFail($tour->id);
            if (! hash_equals($computed->inputsHash, $this->inputs->for($locked)->hash())) {
                throw TomTomFailure::unavailable('la tournée a changé pendant le calcul');
            }

            // Seul le recalcul explicite enregistre le plan métier. Le cache
            // fournisseur (tracé, trafic et réponse détaillée) reste borné.
            if ($persistPeriods && $computed->provider === TomTomAccounts::PROVIDER && TomTomStorageRights::allows(TomTomStorageRights::ROUTE_PLAN)) {
                $this->persistDrivingPeriods($locked, $computed);
            }

            return $this->store($locked, $computed);
        });
    }

    private function persistDrivingPeriods(Tour $tour, ComputedSchedule $computed): void
    {
        $stops = $computed->schedule['stops'];
        if ($stops === [] || in_array($tour->status->value, ['in_progress', 'completed', 'cancelled'], true)) {
            return;
        }

        $legs = array_map(static fn (array $stop): array => [$stop['stopId'], $stop['leg'], $stop['arrivalAt']], $stops);
        $legs[] = [null, $computed->schedule['end']['leg'], $computed->schedule['end']['arrivalAt']];

        foreach ($legs as [, $leg]) {
            if (! ($leg['known'] ?? false)) {
                return;
            }
        }

        $tour->periods()->where('period_type', RecalculateTourRoute::PERIOD_TYPE)->where('status', 'planned')->delete();
        $sequence = (int) $tour->periods()->max('sequence');
        foreach ($legs as [$stopId, $leg, $arrivalAt]) {
            $tour->periods()->create([
                'tour_stop_id' => $stopId,
                'period_type' => RecalculateTourRoute::PERIOD_TYPE,
                'sequence' => ++$sequence,
                'planned_start_at' => $leg['departureAt'],
                'planned_end_at' => $arrivalAt,
                'distance_meters' => $leg['distanceMeters'],
                'travel_minutes' => (int) ceil($leg['durationSeconds'] / 60),
                'status' => 'planned',
            ]);
        }

        $tour->forceFill([
            'distance_meters' => $computed->schedule['summary']['distanceMeters'],
            'driving_time_minutes' => (int) ceil($computed->schedule['summary']['drivingSeconds'] / 60),
        ])->save();
    }

    /**
     * Range l'estimé pour la durée permise. Durée nulle (`no-store`, `max-age=0`) :
     * rien n'est gardé, l'estimé n'est rendu qu'à l'appelant.
     */
    public function store(Tour $tour, ComputedSchedule $computed): TourRouteEstimate
    {
        $now = now()->toImmutable();
        $attributes = [
            'organization_id' => $tour->organization_id,
            'tour_id' => $tour->id,
            'inputs_hash' => $computed->inputsHash,
            'provider' => $computed->provider,
            'complete' => (bool) ($computed->schedule['summary']['complete'] ?? false),
            'summary' => $computed->schedule['summary'],
            'stops' => $computed->schedule['stops'],
            'breaks' => $computed->schedule['breaks'],
            'endpoints' => ['start' => $computed->schedule['start'], 'end' => $computed->schedule['end']],
            'alerts' => $computed->schedule['alerts'],
            'geometry' => PolylineSimplifier::simplify($computed->geometry),
            'computed_at' => $now,
            'expires_at' => $now->addSeconds($computed->ttlSeconds),
            'stale_at' => null,
        ];

        if ($computed->ttlSeconds <= 0) {
            TourRouteEstimate::where('tour_id', $tour->id)->delete();

            return new TourRouteEstimate($attributes);
        }

        return TourRouteEstimate::updateOrCreate(['tour_id' => $tour->id], $attributes);
    }
}
