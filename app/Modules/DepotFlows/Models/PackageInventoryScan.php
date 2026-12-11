<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Models;

use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un scan d'inventaire tel que saisi : code, colis résolu (ou aucun), emplacement où il a été vu. Les doublons
 * sont gardés.
 */
class PackageInventoryScan extends Model
{
    public $timestamps = false;

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['scanned_at' => 'datetime'];
    }

    /** @return BelongsTo<Package, $this> */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }

    /** @return BelongsTo<StockLocation, $this> */
    public function location(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'stock_location_id');
    }
}
