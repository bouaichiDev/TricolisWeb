<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyNote;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Stock\Actions\RejectStockAdjustmentRequestAction;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Shared\Support\AuditContext;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Le sort d'une anomalie en attente, lu sur les demandes de sa dernière décision (`cycle`), et non
 * sur l'événement qui l'a réveillée : on peut donc le rejouer, et le rattraper.
 *
 * - une demande refusée : retour en enquête, la réponse du valideur en note. La décision tombe en
 *   entier, ses demandes sœurs encore en attente aussi ; ce qui a déjà été approuvé reste au compte ;
 * - toutes approuvées : l'anomalie devient finale ;
 * - sinon, il reste une demande à trancher : rien à faire ;
 * - anomalie déjà sortie de l'attente (colis retrouvé, sœur refusée) : rien à faire.
 *
 * Toujours hors de la transaction d'une décision : le verrou de l'anomalie pris d'abord, la lecture
 * vient après le commit de l'autre, et le dernier à valider voit donc forcément les autres (la lecture
 * non verrouillante de REPEATABLE READ dans la transaction de la décision pouvait laisser les deux
 * valideurs concurrents croire à une sœur en attente). Même ordre que le dépôt : anomalie, puis demande.
 */
final readonly class RegularizationSettlement
{
    private const string SISTER_CANCELLED = 'Demande annulée : une autre correction de la même décision a été refusée.';

    public function __construct(private AnomalyTransitions $transitions, private RejectStockAdjustmentRequestAction $reject) {}

    public function settle(string $anomalyId, AuditContext $context): void
    {
        DB::transaction(function () use ($anomalyId, $context): void {
            $anomaly = PackageAnomaly::whereKey($anomalyId)->lockForUpdate()->first();
            if ($anomaly === null || $anomaly->status !== AnomalyCodes::awaitingApproval()) {
                return;
            }

            $requests = $this->lastDecision($anomaly);
            if ($requests->isEmpty()) {
                return;
            }
            $refused = $requests->first(static fn (StockAdjustmentRequest $request): bool => $request->status === StockAdjustmentRequestStatus::REJECTED);

            if ($refused !== null) {
                $this->refused($anomaly, $refused, $requests, $context);
            } elseif ($requests->every(static fn (StockAdjustmentRequest $request): bool => $request->status === StockAdjustmentRequestStatus::APPROVED)) {
                $this->approved($anomaly, $requests->last(), $context);
            }
        }, 3);
    }

    /**
     * Le rattrapage : une anomalie en attente sans plus aucune demande à trancher, parce que son règlement
     * a échoué ou n'a jamais tourné, se règle quand on la relit. Sans auteur : le système constate.
     */
    public function heal(PackageAnomaly $anomaly): void
    {
        if ($anomaly->status !== AnomalyCodes::awaitingApproval() || $this->lastDecision($anomaly)->contains(static fn (StockAdjustmentRequest $request): bool => $request->isPending())) {
            return;
        }

        $this->settle($anomaly->id, new AuditContext($anomaly->organization_id));
        $anomaly->refresh();
    }

    /**
     * @return Collection<int, StockAdjustmentRequest>
     */
    private function lastDecision(PackageAnomaly $anomaly): Collection
    {
        return StockAdjustmentRequest::whereIn('id', $anomaly->adjustments()->where('cycle', (int) $anomaly->adjustments()->max('cycle'))->select('stock_adjustment_request_id'))
            ->orderBy('reviewed_at')->orderBy('id')->get();
    }

    private function approved(PackageAnomaly $anomaly, StockAdjustmentRequest $last, AuditContext $context): void
    {
        $this->transitions->apply($anomaly, AnomalyCodes::regularized(), 'regularized', ['resolved_by' => $context->user?->id ?? $last->reviewed_by, 'resolved_at' => now()], [
            'reason' => $anomaly->resolution, 'stockEffect' => 'movements', 'stockAdjustmentRequestId' => $last->id, 'stockMovementId' => $last->stock_movement_id,
        ], $context);
    }

    /**
     * @param  Collection<int, StockAdjustmentRequest>  $requests
     */
    private function refused(PackageAnomaly $anomaly, StockAdjustmentRequest $refused, Collection $requests, AuditContext $context): void
    {
        $this->transitions->apply($anomaly, AnomalyCodes::investigating(), 'regularization_rejected', ['resolution' => null],
            ['stockAdjustmentRequestId' => $refused->id, 'comment' => $refused->review_comment], $context);
        PackageAnomalyNote::create([
            'package_anomaly_id' => $anomaly->id, 'author_id' => $context->user?->id ?? $refused->reviewed_by, 'note' => "Demande de correction refusée : {$refused->review_comment}", 'created_at' => now(),
        ]);

        $requests->filter(static fn (StockAdjustmentRequest $sister): bool => $sister->isPending())->each(fn (StockAdjustmentRequest $sister) => $this->reject->execute(
            $sister, self::SISTER_CANCELLED, $context, now()->toDateTimeString(), self::SISTER_CANCELLED,
        ));
    }
}
