<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockBalance;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Stock\Models\StockMovement;
use App\Shared\Database\MorphMap;
use App\Shared\Support\Money;

/**
 * Trois choses que l'écran ne doit pas confondre, et que rien ne recalcule ici :
 *
 * - `stock.operational` : le colis est-il dans la vue du dépôt (la requête même de
 *   l'appareil, `DepotStock::atDepot`) ? L'anomalie l'en retient-elle ?
 * - `stock.lines` : la comptabilité de ses articles, soldes tels qu'ils sont, et ce que ce colis
 *   en a déjà retiré par une correction approuvée (`approvedQuantity`) ;
 * - `regularization` : les demandes de correction et les mouvements nés de cette anomalie.
 */
final readonly class AnomalyStockView
{
    public function __construct(private PackageStockLinks $links, private DepotStock $depotStock, private RegularizationLedger $ledger) {}

    /**
     * @return array<string, mixed>
     */
    public function stock(PackageAnomaly $anomaly): array
    {
        $package = $anomaly->package;
        $location = $package->current_stock_location_id === null ? null : StockLocation::whereKey($package->current_stock_location_id)->value('location_code');
        $approved = $this->ledger->approvedByLine($package->id);

        return [
            'operational' => [
                'available' => $anomaly->depot_id !== null && $this->depotStock->atDepot($anomaly->organization_id, $anomaly->depot_id)->whereKey($package->id)->exists(),
                'heldByAnomaly' => AnomalyStockHold::isHeld($package->id), 'locationCode' => $location,
            ],
            'lines' => array_map(fn (array $line): array => [
                ...$line, ...$this->figures($line),
                'approvedQuantity' => isset($approved[$line['orderLineId']]) ? Money::round($approved[$line['orderLineId']], 3) : null,
            ], $this->links->lines($package)),
        ];
    }

    /**
     * @return array{requests: list<array<string, mixed>>, movements: list<array<string, mixed>>}
     */
    public function regularization(PackageAnomaly $anomaly): array
    {
        $requests = StockAdjustmentRequest::with(['stockItem:id,article_code,description', 'stockLocation:id,location_code', 'reviewer:id,first_name,last_name', 'stockMovement.sourceLocation:id,location_code', 'stockMovement.destinationLocation:id,location_code'])
            ->whereIn('id', $anomaly->adjustments()->select('stock_adjustment_request_id'))->orderBy('created_at')->orderBy('id')->get();

        return [
            'requests' => $requests->map(static fn (StockAdjustmentRequest $request): array => [
                'id' => $request->id, 'status' => $request->status->value, 'statusLabel' => $request->status->label(), 'isPending' => $request->status === StockAdjustmentRequestStatus::PENDING,
                'articleCode' => $request->stockItem?->article_code, 'description' => $request->stockItem?->description, 'locationCode' => $request->stockLocation?->location_code,
                'displayedQuantity' => (string) $request->displayed_quantity, 'requestedQuantity' => (string) $request->requested_quantity,
                'reviewedAt' => $request->reviewed_at?->toIso8601String(), 'reviewerName' => $request->reviewer?->fullName(), 'reviewComment' => $request->review_comment,
                'stockMovementId' => $request->stock_movement_id, 'createdAt' => $request->created_at?->toIso8601String(),
            ])->values()->all(),
            'movements' => $requests->filter(static fn (StockAdjustmentRequest $request): bool => $request->stockMovement !== null)->map(static fn (StockAdjustmentRequest $request): array => [
                'id' => $request->stockMovement->id, 'stockAdjustmentRequestId' => $request->id, 'articleCode' => $request->stockItem?->article_code,
                'movementType' => $request->stockMovement->movement_type, 'quantity' => (string) $request->stockMovement->quantity,
                'direction' => $request->stockMovement->source_location_id !== null ? 'outbound' : 'inbound',
                'locationCode' => ($request->stockMovement->sourceLocation ?? $request->stockMovement->destinationLocation)?->location_code,
                'createdAt' => $request->stockMovement->created_at?->toIso8601String(),
            ])->values()->all(),
        ];
    }

    /**
     * @param  array{orderLineId: string, stockItemId: string|null}  $line
     * @return array<string, string|null>
     */
    private function figures(array $line): array
    {
        $consumed = StockMovement::where('source_entity_type', MorphMap::ORDER_LINE)->where('source_entity_id', $line['orderLineId'])->toBase()->selectRaw('SUM(quantity) AS total')->value('total');
        $base = ['consumedQuantity' => $consumed === null ? null : Money::round((string) $consumed, 3), 'quantityOnHand' => null, 'reservedQuantity' => null, 'availableQuantity' => null];

        if ($line['stockItemId'] === null) {
            return $base;
        }
        $totals = StockBalance::where('stock_item_id', $line['stockItemId'])->toBase()->selectRaw('SUM(quantity) AS onHand, SUM(reserved_quantity) AS reserved, SUM(available_quantity) AS free')->first();
        $figure = static fn (mixed $value): string => Money::round((string) ($value ?? '0'), 3);

        return [...$base, 'quantityOnHand' => $figure($totals?->onHand), 'reservedQuantity' => $figure($totals?->reserved), 'availableQuantity' => $figure($totals?->free)];
    }
}
