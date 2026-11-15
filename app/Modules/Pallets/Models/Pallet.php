<?php

declare(strict_types=1);

namespace App\Modules\Pallets\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Une palette physique du dépôt : référence, emplacement, colis portés. L'identifiant vient de l'appareil
 * (création hors ligne) ; la référence en dérive ({@see self::referenceFor()}).
 */
class Pallet extends Model
{
    public const string ACTIVE = 'active';

    /** Vidée et retirée : elle reste dans l'historique. */
    public const string DISMANTLED = 'dismantled';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /** `PAL-` et les 8 derniers caractères de l'identifiant (aléatoires d'un ULID) : unique, connu hors ligne. */
    public static function referenceFor(string $id): string
    {
        return 'PAL-'.mb_strtoupper(mb_substr($id, -8));
    }

    /**
     * @return BelongsTo<Depot, $this>
     */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /**
     * @return BelongsTo<StockLocation, $this>
     */
    public function location(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'stock_location_id');
    }

    /**
     * @return BelongsToMany<Package, $this>
     */
    public function packages(): BelongsToMany
    {
        return $this->belongsToMany(Package::class, 'pallet_packages', 'pallet_id', 'package_id');
    }
}
