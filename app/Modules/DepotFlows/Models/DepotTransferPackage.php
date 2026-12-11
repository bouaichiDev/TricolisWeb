<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Models;

use App\Modules\Packages\Models\Package;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un colis d'un transfert : prévu, chargé (scanné au départ), expédié, ou retiré avant l'expédition.
 */
class DepotTransferPackage extends Model
{
    use HasUlid;

    public const string PLANNED = 'planned';

    public const string LOADED = 'loaded';

    public const string SHIPPED = 'shipped';

    public const string REMOVED = 'removed';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['loaded_at' => 'datetime'];
    }

    /** @return BelongsTo<DepotTransfer, $this> */
    public function transfer(): BelongsTo
    {
        return $this->belongsTo(DepotTransfer::class, 'depot_transfer_id');
    }

    /** @return BelongsTo<Package, $this> */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }
}
