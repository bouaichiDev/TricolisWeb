<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Une session d'inventaire des colis d'un dépôt (objectif 6) : dépôt entier, zone ou emplacement ; ouverte,
 * soumise, validée ou rejetée. La validation n'a aucun effet automatique sur le stock.
 */
class PackageInventory extends Model
{
    public const string OPEN = 'open';

    public const string SUBMITTED = 'submitted';

    public const string VALIDATED = 'validated';

    public const string REJECTED = 'rejected';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['started_at' => 'datetime', 'submitted_at' => 'datetime', 'decided_at' => 'datetime', 'version' => 'integer'];
    }

    /** `INV-` et les 8 derniers caractères de l'identifiant tiré sur l'appareil. */
    public static function referenceFor(string $id): string
    {
        return 'INV-'.mb_strtoupper(mb_substr($id, -8));
    }

    /** @return BelongsTo<Depot, $this> */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /** @return BelongsTo<StockLocation, $this> */
    public function location(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'stock_location_id');
    }

    /** @return HasMany<PackageInventoryLine, $this> */
    public function lines(): HasMany
    {
        return $this->hasMany(PackageInventoryLine::class, 'package_inventory_id');
    }

    /** @return HasMany<PackageInventoryScan, $this> */
    public function scans(): HasMany
    {
        return $this->hasMany(PackageInventoryScan::class, 'package_inventory_id');
    }
}
