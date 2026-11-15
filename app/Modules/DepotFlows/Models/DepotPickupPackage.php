<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Models;

use App\Modules\Packages\Models\Package;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un colis d'un retrait : remis (`handed`) ou manquant (`missing`), avec l'emplacement d'où il est sorti.
 */
class DepotPickupPackage extends Model
{
    use HasUlid;

    public const string HANDED = 'handed';

    public const string MISSING = 'missing';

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

    /** @return BelongsTo<DepotPickup, $this> */
    public function pickup(): BelongsTo
    {
        return $this->belongsTo(DepotPickup::class, 'depot_pickup_id');
    }
}
