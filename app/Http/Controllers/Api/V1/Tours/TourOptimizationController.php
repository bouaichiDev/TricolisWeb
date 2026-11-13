<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Tours;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Api\V1\Concerns\RendersPlanningFailures;
use App\Http\Controllers\Api\V1\Concerns\ResolvesTourScope;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Planning\AcceptProposalRequest;
use App\Http\Requests\Api\V1\Planning\ProposeOptimizationRequest;
use App\Http\Resources\Api\V1\Planning\OptimizationProposalResource;
use App\Modules\Planning\Models\TourOptimizationProposal;
use App\Modules\Planning\Optimization\AcceptOptimizationProposal;
use App\Modules\Planning\Optimization\OptimizationRefused;
use App\Modules\Planning\Optimization\ProposeTourOptimization;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Tours\Models\Tour;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * Optimiser l'ordre des arrêts : proposer, puis accepter. Rien ne change avant l'acceptation.
 */
class TourOptimizationController extends Controller
{
    use BuildsAuditContext;
    use RendersPlanningFailures;
    use ResolvesTourScope;

    /**
     * Calculer une proposition.
     *
     * Permission requise : `tours.update`. `lockedStopIds` : arrêts de la tournée
     * qui gardent leur position (les arrêts commencés ou faits la gardent toujours).
     */
    public function propose(ProposeOptimizationRequest $request, Tour $tour, ProposeTourOptimization $action): JsonResponse
    {
        $this->guardTour($tour);
        $this->authorize('update', $tour);
        $this->guardDraftOwner($tour);
        $this->guardReservation($tour);

        $locked = $request->validated('lockedStopIds', []);
        $unknown = array_diff($locked, $tour->stops()->pluck('id')->all());

        if ($unknown !== []) {
            return ApiResponse::validationError('Arrêts inconnus dans cette tournée.', ['lockedStopIds' => array_values($unknown)]);
        }

        try {
            $proposal = $action->execute($tour, (string) $request->user()?->id ?: null, $locked);
        } catch (OptimizationRefused $refused) {
            return $this->refused($refused);
        } catch (TomTomFailure $failure) {
            return $this->tomtomFailure($failure);
        }

        return ApiResponse::created(new OptimizationProposalResource($proposal));
    }

    /**
     * Accepter une proposition : l'ordre passe par le réordonnancement existant, audité.
     *
     * Permission requise : `tours.update`. 409 si la proposition est close,
     * expirée, si la tournée a changé (`stale_proposal`) ou a commencé ; 422 sans
     * `confirm: true` sur une tournée confirmée ou réservée.
     */
    public function accept(AcceptProposalRequest $request, TourOptimizationProposal $proposal, AcceptOptimizationProposal $action): JsonResponse
    {
        return $this->apply($request, $proposal, $action, Tour::findOrFail($proposal->tour_id));
    }

    /** Variante imbriquée : `tours/{tour}/optimization-proposals/{proposal}/accept`. */
    public function acceptForTour(AcceptProposalRequest $request, Tour $tour, TourOptimizationProposal $proposal, AcceptOptimizationProposal $action): JsonResponse
    {
        return $this->apply($request, $proposal, $action, $tour);
    }

    private function apply(AcceptProposalRequest $request, TourOptimizationProposal $proposal, AcceptOptimizationProposal $action, Tour $tour): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        abort_unless($proposal->organization_id === $organizationId && $proposal->tour_id === $tour->id, 404, 'Proposition introuvable.');
        $this->guardDraftOwner($tour);
        $this->guardReservation($tour);
        $this->authorize('update', $tour);

        try {
            $accepted = $action->execute($proposal, $tour, $request->boolean('confirm'), $this->auditContext($request, $organizationId));
        } catch (OptimizationRefused $refused) {
            return $this->refused($refused);
        }

        return ApiResponse::ok(new OptimizationProposalResource($accepted));
    }
}
