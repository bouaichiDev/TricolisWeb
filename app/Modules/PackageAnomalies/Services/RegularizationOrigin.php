<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\Stock\Contracts\StockAdjustmentRequestOrigin;
use App\Modules\Stock\Models\StockAdjustmentRequest;

/**
 * Pour le valideur : de quel colis, de quelle anomalie vient cette demande. Son texte reste neutre,
 * le portail le montre au client avant toute décision : le code-barres et l'anomalie ne s'y écrivent pas.
 */
final class RegularizationOrigin implements StockAdjustmentRequestOrigin
{
    public function of(StockAdjustmentRequest $request): ?array
    {
        $link = PackageAnomalyAdjustment::with('package:id,barcode')->where('stock_adjustment_request_id', $request->id)->first();

        return $link === null ? null : ['kind' => 'package_anomaly', 'anomalyId' => $link->package_anomaly_id, 'barcode' => $link->package?->barcode];
    }
}
