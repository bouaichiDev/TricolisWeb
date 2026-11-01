<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Models;

use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockItem;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Une ligne de commande corrigée par la régularisation d'une anomalie : le colis, la ligne, la
 * quantité que le colis lui retire, et la demande (une par article, donc une ou plusieurs de ces
 * lignes). Le lien part d'ici : le module Stock ignore les anomalies.
 */
#[Fillable(['package_anomaly_id', 'stock_adjustment_request_id', 'package_id', 'order_line_id', 'stock_item_id', 'cycle', 'quantity', 'created_at'])]
class PackageAnomalyAdjustment extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'package_anomaly_adjustments';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['quantity' => 'decimal:3', 'cycle' => 'integer', 'created_at' => 'datetime'];
    }

    /** @return BelongsTo<PackageAnomaly, $this> */
    public function anomaly(): BelongsTo
    {
        return $this->belongsTo(PackageAnomaly::class, 'package_anomaly_id');
    }

    /** @return BelongsTo<Package, $this> */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }

    /** @return BelongsTo<StockAdjustmentRequest, $this> */
    public function request(): BelongsTo
    {
        return $this->belongsTo(StockAdjustmentRequest::class, 'stock_adjustment_request_id');
    }

    /** @return BelongsTo<StockItem, $this> */
    public function stockItem(): BelongsTo
    {
        return $this->belongsTo(StockItem::class, 'stock_item_id');
    }
}
