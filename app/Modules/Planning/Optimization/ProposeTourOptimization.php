<?php

declare(strict_types=1);

namespace App\Modules\Planning\Optimization;

use App\Modules\Planning\Models\TourOptimizationProposal;
use App\Modules\Planning\Schedule\ScheduleStop;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use App\Modules\Planning\Services\RoutingService;
use App\Modules\Planning\TomTom\TomTomAccounts;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Planning\TomTom\TomTomMatrix;
use App\Modules\Planning\TomTom\TomTomStorageRights;
use App\Modules\Tours\Models\Tour;

/**
 * Calcule une proposition d'ordre des arrêts. **Ne modifie pas la tournée.**
 *
 * Matrice TomTom (dépôt + arrêts, une seule par proposition), solveur maison,
 * comparaison avec l'ordre actuel. Les propositions précédentes encore ouvertes
 * sont remplacées. L'optimisation exige TomTom : le fournisseur historique ne rend
 * pas de matrice, et des distances à vol d'oiseau seraient des valeurs inventées.
 *
 * @throws OptimizationRefused|TomTomFailure
 */
final readonly class ProposeTourOptimization
{
    public function __construct(
        private TourScheduleInputs $inputs,
        private TomTomAccounts $accounts,
        private TomTomMatrix $matrix,
        private OptimizationProblemBuilder $builder,
        private RouteOptimizer $optimizer,
    ) {}

    /** @param  list<string>  $lockedStopIds */
    public function execute(Tour $tour, ?string $userId, array $lockedStopIds = []): TourOptimizationProposal
    {
        $account = $this->accounts->for($tour->organization_id, RoutingService::CONFIGURATION_CODE)
            ?? throw OptimizationRefused::of('optimization_requires_tomtom', 'L’optimisation demande TomTom comme fournisseur d’itinéraires.');
        $input = $this->inputs->for($tour, resolve: true);

        if (count($input->stops) < 2) {
            throw OptimizationRefused::of('nothing_to_optimize', 'Il faut au moins deux arrêts à ordonner.');
        }

        $missing = array_values(array_map(
            static fn (ScheduleStop $stop): string => $stop->stopId,
            array_filter($input->stops, static fn (ScheduleStop $stop): bool => ! $stop->point->known()),
        ));

        if (! $input->start->known() || $missing !== []) {
            throw OptimizationRefused::of('missing_coordinates', 'Dépôt ou arrêts sans coordonnées : '.($missing === [] ? 'dépôt' : implode(', ', $missing)).'.');
        }

        $points = [$input->start->pair(), ...array_map(static fn (ScheduleStop $stop): array => $stop->point->pair(), $input->stops)];
        $matrix = $this->matrix->compute($account, $points, $input->departure, $input->vehicleParameters, $tour->id);
        $problem = $this->builder->build($input, $matrix, $lockedStopIds);
        $current = RouteCost::evaluate($problem, $problem->identity());
        $solved = $this->optimizer->solve($problem, (int) config('services.tomtom.optimizer_budget_ms', 3000));
        [$order, $proposed] = $solved['metrics']['cost'] < $current['cost'] ? [$solved['order'], $solved['metrics']] : [$problem->identity(), $current];
        $lifetime = min((int) config('services.tomtom.proposal_ttl_minutes', 60) * 60, $matrix->ttlSeconds > 0 ? $matrix->ttlSeconds : PHP_INT_MAX);

        TourOptimizationProposal::where('tour_id', $tour->id)->where('status', TourOptimizationProposal::PENDING)
            ->update(['status' => TourOptimizationProposal::SUPERSEDED]);

        $metrics = [
            'current_metrics' => self::metrics($current),
            'proposed_metrics' => self::metrics($proposed),
            'gains' => [
                'distanceMeters' => $current['distanceMeters'] - $proposed['distanceMeters'],
                'drivingSeconds' => $current['drivingSeconds'] - $proposed['drivingSeconds'],
                'waitingSeconds' => $current['waitingSeconds'] - $proposed['waitingSeconds'],
                'latenessSeconds' => $current['latenessSeconds'] - $proposed['latenessSeconds'],
                'durationSeconds' => $current['durationSeconds'] - $proposed['durationSeconds'],
                'improved' => $order !== $problem->identity(),
            ],
        ];
        $proposal = TourOptimizationProposal::create([
            'organization_id' => $tour->organization_id,
            'tour_id' => $tour->id,
            'base_hash' => $input->hash(),
            'provider' => TomTomAccounts::PROVIDER,
            'status' => TourOptimizationProposal::PENDING,
            'current_sequence' => $problem->stopIdsOf($problem->identity()),
            'proposed_sequence' => $problem->stopIdsOf($order),
            ...(TomTomStorageRights::allows(TomTomStorageRights::PROPOSAL_METRICS) ? $metrics : self::withoutResults($metrics)),
            'locked_stop_ids' => array_values(array_map(static fn (int $index): string => $problem->stopIds[$index - 1], $problem->locked)),
            'expires_at' => now()->addSeconds($lifetime),
            'created_by' => $userId,
        ]);

        // La réponse montre les chiffres calculés ; seuls l'ordre et deux indicateurs sont rangés sans droit.
        return $proposal->forceFill($metrics);
    }

    /**
     * Sans droit de conservation : ni distance ni durée TomTom en base. Restent deux faits sur
     * l'ordre proposé (meilleur ou non, contrainte bloquante ou non) que l'acceptation relit.
     *
     * @param  array{proposed_metrics: array<string, mixed>, gains: array<string, mixed>}  $metrics
     * @return array<string, mixed>
     */
    private static function withoutResults(array $metrics): array
    {
        return [
            'current_metrics' => [],
            'proposed_metrics' => [],
            'gains' => [
                'improved' => $metrics['gains']['improved'],
                'blocking' => array_sum($metrics['proposed_metrics']['violations'] ?? []) > 0,
            ],
        ];
    }

    /** @param array<string, mixed> $metrics @return array<string, mixed> */
    private static function metrics(array $metrics): array
    {
        unset($metrics['cost']);

        return $metrics;
    }
}
