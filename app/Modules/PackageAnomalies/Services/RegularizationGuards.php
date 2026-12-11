<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * La double régularisation empêchée **en base** (`package_regularization_guards`) : par colis et par ligne de commande,
 * une même quantité cumulée (`$coveredQuantity`, ce qui est déjà retiré plus cette correction) ne se couvre qu'une fois. Deux
 * décisions lues sur le même état tombent sur la même valeur, l'index unique en refuse une ; un complément, parce que la quantité
 * du colis a augmenté depuis, couvre davantage et passe. Le verrou du colis et le grand livre décident d'abord.
 *
 * Une garde se libère au refus de sa demande (constaté au dépôt suivant, sous le verrou du colis) ou à sa réintégration.
 */
final class RegularizationGuards
{
    private const string TABLE = 'package_regularization_guards';

    public function claim(string $packageId, string $orderLineId, string $requestId, string $coveredQuantity): void
    {
        try {
            DB::table(self::TABLE)->insert([
                'id' => (string) Str::ulid(), 'package_id' => $packageId, 'order_line_id' => $orderLineId,
                'stock_adjustment_request_id' => $requestId, 'covered_quantity' => $coveredQuantity, 'active' => 1, 'created_at' => now(),
            ]);
        } catch (UniqueConstraintViolationException) {
            throw PackageAnomalyConflict::alreadyRegularized();
        }
    }

    /** Une demande refusée ne compte plus : sa garde ne retient pas la décision suivante. */
    public function releaseRejected(string $packageId): void
    {
        DB::table(self::TABLE.' as guards')->join('stock_adjustment_requests as requests', 'requests.id', '=', 'guards.stock_adjustment_request_id')
            ->where('guards.package_id', $packageId)->where('guards.active', 1)->where('requests.status', StockAdjustmentRequestStatus::REJECTED->value)
            ->update(['guards.active' => null]);
    }

    public function release(string $requestId): void
    {
        DB::table(self::TABLE)->where('stock_adjustment_request_id', $requestId)->update(['active' => null]);
    }
}
