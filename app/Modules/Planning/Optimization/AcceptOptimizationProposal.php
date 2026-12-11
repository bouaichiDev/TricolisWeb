<?php

declare(strict_types=1);

namespace App\Modules\Planning\Optimization;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Planning\Models\TourOptimizationProposal;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use App\Modules\Planning\TomTom\TomTomStorageRights;
use App\Modules\Tours\Actions\ReorderTourStopsAction;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Applique une proposition : l'ordre passe par le service de séquence existant
 * ({@see ReorderTourStopsAction}, audité `tour_stop.reordered`, itinéraire recalculé),
 * puis l'acceptation est auditée (`tour.optimization_accepted`).
 *
 * Refus : proposition close ou expirée (409), tournée commencée (409), tournée
 * modifiée depuis le calcul (409 `stale_proposal`), tournée confirmée ou réservée
 * sans `confirm: true` (422).
 */
final readonly class AcceptOptimizationProposal
{
    public function __construct(
        private TourScheduleInputs $inputs,
        private ReorderTourStopsAction $reorder,
        private WriteAuditLog $audit,
    ) {}

    public function execute(TourOptimizationProposal $proposal, Tour $tour, bool $confirm, AuditContext $context): TourOptimizationProposal
    {
        return DB::transaction(function () use ($proposal, $tour, $confirm, $context): TourOptimizationProposal {
            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();
            $proposal = TourOptimizationProposal::whereKey($proposal->id)->lockForUpdate()->firstOrFail();
            $this->validate($proposal, $tour, $confirm, $context);
            $this->reorder->execute($tour, $this->fullOrder($tour, $proposal->proposed_sequence), $context);
            $proposal->forceFill([
                'status' => TourOptimizationProposal::ACCEPTED,
                'accepted_by' => $context->user?->id,
                'accepted_at' => now(),
            ])->save();

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.optimization_accepted',
                $tour,
                ['stopIds' => $proposal->current_sequence],
                // Les gains chiffrés sont des Résultats TomTom : l'audit ne les garde qu'avec le droit.
                ['stopIds' => $proposal->proposed_sequence, 'proposalId' => $proposal->id, ...(TomTomStorageRights::allows(TomTomStorageRights::PROPOSAL_METRICS) ? ['gains' => $proposal->gains] : [])],
                null,
                $context->ipAddress,
            );

            return $proposal;
        });
    }

    private function validate(TourOptimizationProposal $proposal, Tour $tour, bool $confirm, AuditContext $context): void
    {
        if ($tour->locked_by !== null && $tour->locked_by !== $context->user?->id) {
            throw OptimizationRefused::of('tour_reserved', 'La tournée est réservée par un autre planificateur.', 409);
        }

        if ($proposal->status !== TourOptimizationProposal::PENDING) {
            throw OptimizationRefused::of('proposal_closed', 'Cette proposition n’est plus ouverte.', 409);
        }

        if ($proposal->expires_at->isPast()) {
            throw OptimizationRefused::of('proposal_expired', 'Cette proposition a expiré : relancez le calcul.', 409);
        }

        if ($tour->actual_start_at !== null || in_array($tour->status, [TourStatus::IN_PROGRESS, TourStatus::COMPLETED, TourStatus::CANCELLED], true)) {
            throw OptimizationRefused::of('tour_started', 'La tournée a commencé ou est close : son ordre ne change plus.', 409);
        }

        if (($tour->status === TourStatus::CONFIRMED || $tour->locked_by !== null) && ! $confirm) {
            throw OptimizationRefused::of('confirmation_required', 'Tournée confirmée ou réservée : confirmez explicitement (`confirm: true`).');
        }

        if (! hash_equals($proposal->base_hash, $this->inputs->for($tour)->hash())) {
            throw OptimizationRefused::of('stale_proposal', 'La tournée a changé depuis le calcul : relancez-le.', 409);
        }

        if (($proposal->gains['blocking'] ?? false) === true || array_sum($proposal->proposed_metrics['violations'] ?? []) > 0) {
            throw OptimizationRefused::of('blocking_constraints', 'La proposition contient des contraintes bloquantes.', 409);
        }
    }

    /**
     * Tous les arrêts, comme l'exige le réordonnancement : les arrêts hors trajet
     * (passés, annulés) gardent leur rang, les autres prennent l'ordre proposé.
     *
     * @param  list<string>  $proposed
     * @return list<string>
     */
    private function fullOrder(Tour $tour, array $proposed): array
    {
        $routed = array_flip($proposed);
        $next = 0;

        return $tour->stops()->orderBy('sequence')->pluck('id')
            ->map(static function (string $id) use ($routed, $proposed, &$next): string {
                return isset($routed[$id]) ? $proposed[$next++] : $id;
            })->all();
    }
}
