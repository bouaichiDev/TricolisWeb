<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Listeners;

use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\PackageAnomalies\Services\RegularizationSettlement;
use App\Modules\Stock\Events\StockAdjustmentRequestReviewed;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Une demande de correction vient d'être tranchée : si elle naît d'une régularisation, son anomalie
 * suit, **après le commit** de la décision (`RegularizationSettlement`). Une décision annulée ne règle
 * donc rien ; un règlement en échec n'annule pas une décision validée, il se rattrape à la relecture.
 */
final readonly class SettleRegularization
{
    public function __construct(private RegularizationSettlement $settlement) {}

    public function handle(StockAdjustmentRequestReviewed $event): void
    {
        $anomalyId = PackageAnomalyAdjustment::where('stock_adjustment_request_id', $event->request->id)->value('package_anomaly_id');
        if ($anomalyId === null) {
            return;
        }

        DB::afterCommit(function () use ($anomalyId, $event): void {
            try {
                $this->settlement->settle($anomalyId, $event->context);
            } catch (Throwable $exception) {
                report($exception);
            }
        });
    }
}
