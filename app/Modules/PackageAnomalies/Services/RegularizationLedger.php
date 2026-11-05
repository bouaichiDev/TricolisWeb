<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\PackageAnomalies\Models\PackageAnomalyReintegration;
use App\Modules\Stock\Contracts\OrderLineStockSettlements;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Shared\Support\Money;
use Illuminate\Database\Eloquent\Builder;

/**
 * Ce qui a été approuvé, toutes anomalies confondues : un colis physique ne se compte qu'une fois,
 * qu'il réapparaisse ou qu'une nouvelle anomalie s'ouvre. Plusieurs colis pouvant porter le même
 * article, tout se lit par colis et par ligne de commande, jamais par article seul.
 *
 * Une correction approuvée reste au compte même si le colis est retrouvé ensuite : rien ne la
 * recrédite d'office (`ResolveAnomalyAsFound`). Elle n'en sort que réintégrée (`ReintegratePackageStock`) : le
 * stock l'a récupérée, et une nouvelle perte du colis redevient à corriger.
 */
final class RegularizationLedger implements OrderLineStockSettlements
{
    /**
     * @return array<string, string> orderLineId => quantité que ce colis a déjà retirée
     */
    public function approvedByLine(string $packageId): array
    {
        return $this->byLine(PackageAnomalyAdjustment::where('package_id', $packageId));
    }

    /**
     * @param  list<string>  $orderLineIds
     * @return array<string, string> orderLineId => quantité déjà retirée, tous colis confondus
     */
    public function quantities(array $orderLineIds): array
    {
        return $orderLineIds === [] ? [] : $this->byLine(PackageAnomalyAdjustment::whereIn('order_line_id', $orderLineIds));
    }

    public function hasPendingRequest(string $packageId): bool
    {
        return PackageAnomalyAdjustment::where('package_id', $packageId)->whereHas('request', self::status(StockAdjustmentRequestStatus::PENDING))->exists();
    }

    /**
     * Par article, ce que les mouvements approuvés pour ce colis ont réellement retiré : le montant à
     * corriger à la main s'il revient. Pas la quantité du colis : un solde plus bas a été corrigé à zéro.
     *
     * @return list<array{stockItemId: string, articleCode: string|null, description: string|null, quantity: string}>
     */
    public function movedByArticle(string $packageId): array
    {
        $requests = StockAdjustmentRequest::with(['stockItem:id,article_code,description', 'stockMovement:id,quantity'])
            ->whereIn('id', PackageAnomalyAdjustment::where('package_id', $packageId)->select('stock_adjustment_request_id'))
            ->whereNotIn('id', PackageAnomalyReintegration::query()->select('stock_adjustment_request_id'))
            ->where('status', StockAdjustmentRequestStatus::APPROVED->value)->whereNotNull('stock_movement_id')->orderBy('id')->get();

        return $requests->groupBy('stock_item_id')->map(static fn ($group): array => [
            'stockItemId' => $group->first()->stock_item_id,
            'articleCode' => $group->first()->stockItem?->article_code,
            'description' => $group->first()->stockItem?->description,
            'quantity' => Money::round($group->reduce(static fn (string $sum, StockAdjustmentRequest $request): string => Money::add($sum, (string) $request->stockMovement?->quantity), '0'), 3),
        ])->values()->all();
    }

    /**
     * @param  Builder<PackageAnomalyAdjustment>  $adjustments
     * @return array<string, string>
     */
    private function byLine(Builder $adjustments): array
    {
        // Somme SQL brute : `sum()` d'Eloquent la rendrait en flottant.
        return $adjustments->whereNotNull('order_line_id')->whereHas('request', self::status(StockAdjustmentRequestStatus::APPROVED))
            ->whereNotIn('stock_adjustment_request_id', PackageAnomalyReintegration::query()->select('stock_adjustment_request_id'))
            ->toBase()->selectRaw('order_line_id, SUM(quantity) AS total')->groupBy('order_line_id')->pluck('total', 'order_line_id')
            ->map(static fn (mixed $total): string => (string) $total)->all();
    }

    /**
     * @return callable(Builder<StockAdjustmentRequest>): Builder<StockAdjustmentRequest>
     */
    private static function status(StockAdjustmentRequestStatus $status): callable
    {
        return static fn (Builder $request): Builder => $request->where('status', $status->value);
    }
}
