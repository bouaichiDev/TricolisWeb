<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Actions;

use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\PackageAnomalies\Services\AnomalyTransitions;
use App\Modules\PackageAnomalies\Services\PackageStockLinks;
use App\Modules\PackageAnomalies\Services\RegularizationGuards;
use App\Modules\PackageAnomalies\Services\RegularizationLedger;
use App\Modules\PackageAnomalies\Services\RegularizationPlan;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Actions\CreateStockAdjustmentRequestAction;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Un responsable décide de régulariser, avec motif, après enquête (`investigating` : la
 * transition du référentiel l'exige). **Rien ne sort du stock ici.**
 *
 * - Du stock à corriger (`RegularizationPlan`, déduit ce que ce colis a déjà retiré, toutes anomalies
 *   confondues) : une demande de correction par article, par l'action du portail ; l'approbation suit
 *   les règles habituelles, et seule elle crée le mouvement. L'anomalie attend (`awaiting_approval`) :
 *   `SettleRegularization` la termine. Une demande déjà en attente sur l'article refuse tout d'un bloc
 *   (409). Le portail montre ces demandes au client, dont c'est le stock, avant toute décision : leur
 *   texte reste neutre, sans code-barres ni anomalie ; le valideur retrouve l'origine sur la fiche.
 * - Rien à corriger (colis transporté sans stock tenu, article déjà sorti à la confirmation,
 *   sans solde, déjà corrigé) : aucun mouvement ne peut exister. La régularisation est alors une
 *   décision motivée et auditée, finale tout de suite ; le colis reste hors du stock opérationnel.
 * - Colis livré, ou demande du même colis en attente : refus (409), sans rien écrire.
 */
final readonly class RegularizePackageAnomaly
{
    /** Le texte que le client lit au portail : aucun détail d'enquête. */
    public const string PORTAL_REASON = 'Correction de stock suite à un écart constaté par le transporteur.';

    public function __construct(
        private AnomalyTransitions $transitions,
        private PackageStockLinks $links,
        private RegularizationPlan $plan,
        private CreateStockAdjustmentRequestAction $requests,
        private RegularizationGuards $guards,
        private RegularizationLedger $ledger,
    ) {}

    public function execute(PackageAnomaly $anomaly, string $reason, ?int $version, AuditContext $context): PackageAnomaly
    {
        return DB::transaction(function () use ($anomaly, $reason, $version, $context): PackageAnomaly {
            $locked = $this->transitions->lock($anomaly, $version);
            if ($locked->status !== AnomalyCodes::investigating()) {
                throw PackageAnomalyConflict::notAllowed();
            }

            $reason = trim($reason);
            // Deux anomalies du même colis ne décident pas en même temps : chacune compterait le colis.
            $package = Package::whereKey($locked->package_id)->lockForUpdate()->firstOrFail();
            $refusal = $this->plan->refusal($package);
            if ($refusal !== null) {
                throw $refusal;
            }

            $lines = $this->links->lines($package);
            $plan = $this->plan->for($package, $lines);
            $values = ['reason' => $reason, 'stockLines' => array_map(static fn (array $line): array => array_intersect_key($line, array_flip(['orderLineId', 'stockItemId', 'quantity', 'state'])), $lines)];

            if ($plan === []) {
                return $this->transitions->apply($locked, AnomalyCodes::regularized(), 'regularized',
                    ['resolved_by' => $context->user?->id, 'resolved_at' => now(), 'resolution' => $reason], [...$values, 'stockEffect' => $this->hasMoved($locked) ? 'movements' : 'none'], $context);
            }

            return $this->transitions->apply($locked, AnomalyCodes::awaitingApproval(), 'regularization_requested',
                ['resolution' => $reason], [...$values, 'stockAdjustmentRequestIds' => $this->deposit($locked, $package, $plan, $context)], $context);
        });
    }

    /** Une décision reprise après un refus partiel : ce qui avait été approuvé a bien bougé le stock. */
    private function hasMoved(PackageAnomaly $anomaly): bool
    {
        return $anomaly->adjustments()->whereHas('request', static fn ($request) => $request->where('status', StockAdjustmentRequestStatus::APPROVED->value))->exists();
    }

    /**
     * Une demande par article, et par ligne de commande ce que le colis lui retire.
     *
     * @param  list<array<string, mixed>>  $plan
     * @return list<string>
     */
    private function deposit(PackageAnomaly $anomaly, Package $package, array $plan, AuditContext $context): array
    {
        $cycle = (int) $anomaly->adjustments()->max('cycle') + 1;
        $requestIds = [];
        $this->guards->releaseRejected($package->id);
        $withdrawn = $this->ledger->approvedByLine($package->id);

        foreach ($plan as $correction) {
            $request = $this->requests->execute($correction['item'], $correction['location'], $correction['target'], self::PORTAL_REASON, "Quantité concernée : {$correction['quantity']}.", $context);
            foreach ($correction['lines'] as $line) {
                PackageAnomalyAdjustment::create([
                    'package_anomaly_id' => $anomaly->id, 'stock_adjustment_request_id' => $request->id, 'package_id' => $package->id, 'order_line_id' => $line['orderLineId'],
                    'stock_item_id' => $correction['item']->id, 'cycle' => $cycle, 'quantity' => $line['quantity'], 'created_at' => now(),
                ]);
                $this->guards->claim($package->id, $line['orderLineId'], $request->id, bcadd($withdrawn[$line['orderLineId']] ?? '0', (string) $line['quantity'], 3));
            }
            $requestIds[] = $request->id;
        }

        return $requestIds;
    }
}
