<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Models;

use App\Modules\Identity\Models\User;
use App\Modules\Stock\Models\StockItem;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Une correction approuvée rendue au stock, une seule fois (unique sur la demande) : le colis retrouvé, l'emplacement, le
 * mouvement d'entrée, le motif, l'auteur. Le lien part d'ici : le module Stock ignore les anomalies.
 */
#[Fillable(['organization_id', 'package_anomaly_id', 'package_id', 'stock_adjustment_request_id', 'stock_item_id', 'stock_location_id', 'stock_movement_id', 'quantity', 'reason', 'created_by', 'created_at'])]
class PackageAnomalyReintegration extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'package_anomaly_reintegrations';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['quantity' => 'decimal:3', 'created_at' => 'datetime'];
    }

    /** @return BelongsTo<StockItem, $this> */
    public function stockItem(): BelongsTo
    {
        return $this->belongsTo(StockItem::class, 'stock_item_id');
    }

    /** @return BelongsTo<StockLocation, $this> */
    public function stockLocation(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'stock_location_id');
    }

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
