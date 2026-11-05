<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\Order;
use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyReintegration;
use App\Modules\PackageAnomalies\Services\AnomalyLocations;
use App\Modules\PackageAnomalies\Services\AnomalyStockHold;
use App\Modules\PackageAnomalies\Services\OrderExitCoverage;
use App\Modules\PackageAnomalies\Services\RegularizationGuards;
use App\Modules\PackageAnomalies\Services\RegularizationPlan;
use App\Modules\PackageAnomalies\Services\ReintegrationView;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Actions\CreateStockMovementAction;
use App\Modules\Stock\DTOs\CreateStockMovementData;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockBalance;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Stock\Services\StockAdjustmentSettings;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use App\Shared\Support\Money;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Le geste explicite d'un responsable : un colis retrouvé après une correction approuvée rentre au stock comptable, par un
 * mouvement d'entrée du module Stock. Jamais d'office (`ResolveAnomalyAsFound`).
 *
 * Par correction non encore réintégrée, un mouvement de la quantité **réellement retirée** par elle : pas celle du colis, un
 * solde plus bas ayant pu être corrigé à zéro. Le type de mouvement est celui des corrections : au portail, le client lit une
 * correction, sans colis ni anomalie. Refusé si la commande a passé sa confirmation avec cette correction (`OrderExitCoverage`) : elle
 * tient lieu de sortie, le solde est juste, et aucun mouvement ne ressortirait ces unités quand le colis part.
 *
 * Verrous : anomalie, colis, demandes puis commande, dans l'ordre de la régularisation (3 essais si un interblocage survient quand
 * même). Deux gestes concurrents : le second attend, puis ne trouve plus rien ; si un chemin passait à côté, l'index unique sur la
 * demande fait tout annuler (mouvement compris). Une fois réintégrée, la correction sort du grand livre : le colis perdu de
 * nouveau se régularise de nouveau, et cette autre correction se réintégrera à son tour.
 */
final readonly class ReintegratePackageStock
{
    public function __construct(
        private CreateStockMovementAction $movements,
        private StockAdjustmentSettings $settings,
        private RegularizationPlan $plan,
        private RegularizationGuards $guards,
        private WriteAuditLog $audit,
    ) {}

    public function execute(PackageAnomaly $anomaly, string $reason, string $locationId, ?int $version, AuditContext $context): PackageAnomaly
    {
        return DB::transaction(function () use ($anomaly, $reason, $locationId, $version, $context): PackageAnomaly {
            $locked = PackageAnomaly::whereKey($anomaly->id)->lockForUpdate()->firstOrFail();
            if ($version !== null && $locked->version !== $version) {
                throw PackageAnomalyConflict::stale();
            }
            if ($locked->status !== AnomalyCodes::found()) {
                throw PackageAnomalyConflict::notFoundYet();
            }
            $package = Package::whereKey($locked->package_id)->lockForUpdate()->firstOrFail();
            $this->assertInStock($package);
            $location = AnomalyLocations::find($locked, $locationId);
            $requests = ReintegrationView::pendingRequests($package->id)->with('stockMovement:id,quantity')->lockForUpdate()->get();
            if ($requests->isEmpty()) {
                throw PackageAnomalyConflict::nothingToReintegrate();
            }
            // Verrouillée : une confirmation en cours se termine d'abord, celle qui suit voit la réintégration.
            if (OrderExitCoverage::covers($package->id, Order::whereKey($package->order_id)->lockForUpdate()->firstOrFail())) {
                throw PackageAnomalyConflict::coveredByOrder();
            }

            $before = $this->balances($requests, $location);
            $written = $requests->map(fn (StockAdjustmentRequest $request): array => $this->reintegrate($locked, $request, $location, trim($reason), $context))->all();
            $locked->forceFill(['version' => $locked->version + 1])->save();

            $this->audit->execute($context->organizationId, $context->user, 'package_anomaly.reintegrated', $locked, ['balances' => $before], [
                'reason' => trim($reason), 'stockLocationId' => $location->id, 'articles' => $written, 'balances' => $this->balances($requests, $location),
            ], null, $context->ipAddress);

            return $locked;
        }, 3);
    }

    private function assertInStock(Package $package): void
    {
        if ($this->plan->isDelivered($package->id)) {
            throw PackageAnomalyConflict::delivered();
        }
        if (AnomalyStockHold::isHeld($package->id)) {
            throw PackageAnomalyConflict::stillHeld();
        }
    }

    /**
     * @return array{stockAdjustmentRequestId: string, stockItemId: string, stockMovementId: string, quantity: string}
     */
    private function reintegrate(PackageAnomaly $anomaly, StockAdjustmentRequest $request, StockLocation $location, string $reason, AuditContext $context): array
    {
        $id = (string) Str::ulid();
        $quantity = Money::round((string) $request->stockMovement->quantity, 3);
        $now = now()->toDateTimeString();
        $row = new PackageAnomalyReintegration([
            'organization_id' => $anomaly->organization_id, 'package_anomaly_id' => $anomaly->id, 'package_id' => $anomaly->package_id, 'stock_adjustment_request_id' => $request->id,
            'stock_item_id' => $request->stock_item_id, 'stock_location_id' => $location->id, 'quantity' => $quantity, 'reason' => $reason, 'created_by' => $context->user?->id, 'created_at' => $now,
        ]);
        $row->id = $id;

        try {
            // La ligne d'abord : si l'index refuse, aucun mouvement n'est créé.
            $row->save();
        } catch (UniqueConstraintViolationException) {
            throw PackageAnomalyConflict::alreadyReintegrated();
        }
        $movement = $this->movements->execute(new CreateStockMovementData(
            stockItemId: $request->stock_item_id,
            movementType: $this->settings->movementType($anomaly->organization_id),
            quantity: $quantity,
            destinationLocationId: $location->id,
            sourceEntityType: MorphMap::STOCK_REINTEGRATION,
            sourceEntityId: $id,
        ), $context, $now);
        $row->forceFill(['stock_movement_id' => $movement->id])->save();
        $this->guards->release($request->id);

        return ['stockAdjustmentRequestId' => $request->id, 'stockItemId' => $request->stock_item_id, 'stockMovementId' => $movement->id, 'quantity' => $quantity];
    }

    /**
     * Le solde de ces articles à cet emplacement : les anciennes et nouvelles valeurs de l'audit.
     *
     * @param  Collection<int, StockAdjustmentRequest>  $requests
     * @return array<string, string> stockItemId => quantité
     */
    private function balances(Collection $requests, StockLocation $location): array
    {
        $balances = StockBalance::where('stock_location_id', $location->id)->whereIn('stock_item_id', $requests->pluck('stock_item_id'))->pluck('quantity', 'stock_item_id');

        return $requests->pluck('stock_item_id')->unique()->mapWithKeys(static fn (string $itemId): array => [$itemId => Money::round((string) ($balances[$itemId] ?? '0'), 3)])->all();
    }
}
