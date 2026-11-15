<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Models;

use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un colis attendu par une session d'inventaire, figé à l'ouverture avec son emplacement enregistré.
 */
class PackageInventoryLine extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /** @return BelongsTo<Package, $this> */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }

    /** @return BelongsTo<StockLocation, $this> */
    public function expectedLocation(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'expected_location_id');
    }
}
