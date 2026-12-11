<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Orders\Enums\OrderStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\Stock\Models\StockMovement;
use App\Shared\Database\MorphMap;

/**
 * Une correction approuvée et pas encore réintégrée tient-elle lieu de la sortie de stock de la commande ?
 *
 * Elle la remplace dès que la confirmation est passée avec elle : le planificateur a vu la ligne déjà sortie et n'a rien retiré
 * pour ces unités, et aucune autre sortie ne viendra. Les réintégrer laisserait au solde des unités qui partent avec le colis.
 *
 * - commande annulée : rien ne ressortira ces unités, la réintégration reste juste ;
 * - commande en brouillon sans sortie sur ces lignes : la prochaine confirmation retirera ce que la réintégration aura rendu ;
 * - commande en brouillon avec une sortie sur ces lignes : la reconfirmation la verrait « déjà sortie », elle ne retirerait plus rien ;
 * - tout autre statut : la confirmation est passée.
 */
final class OrderExitCoverage
{
    public static function covers(string $packageId, Order $order): bool
    {
        $lines = PackageAnomalyAdjustment::where('package_id', $packageId)->whereNotNull('order_line_id')
            ->whereIn('stock_adjustment_request_id', ReintegrationView::pendingRequests($packageId)->select('id'))->pluck('order_line_id');
        if ($lines->isEmpty() || $order->status === OrderStatus::CANCELLED) {
            return false;
        }

        return $order->status !== OrderStatus::DRAFT
            || StockMovement::where('source_entity_type', MorphMap::ORDER_LINE)->whereIn('source_entity_id', $lines)->exists();
    }
}
