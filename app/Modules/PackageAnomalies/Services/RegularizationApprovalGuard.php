<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\Stock\Contracts\StockAdjustmentApprovalGuard;
use App\Modules\Stock\Exceptions\StockConflict;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Shared\Support\Money;

/**
 * Une demande née d'une régularisation porte une cible absolue : solde du moment moins le colis.
 * Si le solde a bougé depuis (réception, sortie, confirmation de la commande), l'appliquer retirerait
 * autre chose que le colis, ou ferait même monter le stock. On refuse donc, plutôt que de recalculer
 * `actuel − colis` ici : la demande affichée au valideur et au client dirait une cible, le mouvement en
 * ferait une autre. Refuser ne change rien : on rejette, puis on régularise de nouveau sur le solde réel.
 *
 * Même refus si le colis a été livré entre-temps : il n'est pas perdu. Une demande ordinaire n'est pas
 * concernée : elle corrige vers la quantité que le client a constatée, quel que soit le solde.
 */
final class RegularizationApprovalGuard implements StockAdjustmentApprovalGuard
{
    public function __construct(private readonly RegularizationPlan $plan) {}

    public function assertApprovable(StockAdjustmentRequest $request, string $currentQuantity): void
    {
        $link = PackageAnomalyAdjustment::with('package')->where('stock_adjustment_request_id', $request->id)->first();
        if ($link === null) {
            return;
        }

        if ($link->package !== null && $this->plan->isDelivered($link->package->id)) {
            throw StockConflict::approvalRefused(PackageAnomalyConflict::delivered()->getMessage());
        }
        if (bccomp(Money::round($currentQuantity, 3), Money::round((string) $request->displayed_quantity, 3), 3) !== 0) {
            throw StockConflict::movedSinceRequest();
        }
    }
}
