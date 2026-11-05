<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Orders\Models\Order;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\PackageAnomalies\Models\PackageAnomalyReintegration;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use Illuminate\Database\Eloquent\Builder;

/**
 * Où en est le stock d'un colis retrouvé, dit clairement à l'écran :
 *
 * - `none` : aucune correction approuvée n'a retiré ce colis, rien à réintégrer ;
 * - `waiting` : du stock a été retiré, mais le colis n'est pas confirmé retrouvé (ou reste retenu) ;
 * - `delivered` : du stock a été retiré, mais le colis a été livré : il n'est pas au dépôt ;
 * - `covered` : la commande a passé sa confirmation avec cette correction, qui tient lieu de sortie (`OrderExitCoverage`) ;
 * - `available` : le responsable peut réintégrer ;
 * - `done` : tout ce qui avait été retiré a été réintégré.
 */
final readonly class ReintegrationView
{
    public const string NONE = 'none';

    public const string WAITING = 'waiting';

    public const string DELIVERED = 'delivered';

    public const string COVERED = 'covered';

    public const string AVAILABLE = 'available';

    public const string DONE = 'done';

    public function __construct(private RegularizationLedger $ledger, private RegularizationPlan $plan) {}

    /**
     * Les corrections approuvées qui ont retiré ce colis du stock, pas encore réintégrées.
     *
     * @return Builder<StockAdjustmentRequest>
     */
    public static function pendingRequests(string $packageId): Builder
    {
        return StockAdjustmentRequest::whereIn('id', PackageAnomalyAdjustment::where('package_id', $packageId)->select('stock_adjustment_request_id'))
            ->whereNotIn('id', PackageAnomalyReintegration::where('package_id', $packageId)->select('stock_adjustment_request_id'))
            ->where('status', StockAdjustmentRequestStatus::APPROVED->value)
            ->whereHas('stockMovement', static fn (Builder $movement) => $movement->whereNotNull('source_location_id'))->orderBy('id');
    }

    /**
     * @return array{state: string, articles: list<array<string, mixed>>, done: list<array<string, mixed>>}
     */
    public function of(PackageAnomaly $anomaly): array
    {
        $done = PackageAnomalyReintegration::with(['stockItem:id,article_code', 'stockLocation:id,location_code', 'author:id,first_name,last_name'])
            ->where('package_id', $anomaly->package_id)->orderBy('created_at')->orderBy('id')->get();
        $articles = self::pendingRequests($anomaly->package_id)->exists() ? $this->ledger->movedByArticle($anomaly->package_id) : [];

        return [
            'state' => match (true) {
                $articles === [] => $done->isEmpty() ? self::NONE : self::DONE,
                $this->plan->isDelivered($anomaly->package_id) => self::DELIVERED,
                self::coveredByOrder($anomaly->package_id) => self::COVERED,
                $anomaly->status !== AnomalyCodes::found() || AnomalyStockHold::isHeld($anomaly->package_id) => self::WAITING,
                default => self::AVAILABLE,
            },
            'articles' => $articles,
            'done' => $done->map(static fn (PackageAnomalyReintegration $row): array => [
                'id' => $row->id, 'articleCode' => $row->stockItem?->article_code, 'quantity' => (string) $row->quantity, 'locationCode' => $row->stockLocation?->location_code,
                'stockMovementId' => $row->stock_movement_id, 'reason' => $row->reason, 'authorName' => $row->author?->fullName(), 'createdAt' => $row->created_at?->toIso8601String(),
            ])->values()->all(),
        ];
    }

    private static function coveredByOrder(string $packageId): bool
    {
        $order = Order::find(Package::whereKey($packageId)->value('order_id'));

        return $order !== null && OrderExitCoverage::covers($packageId, $order);
    }
}
