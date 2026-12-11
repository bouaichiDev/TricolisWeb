<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un colis sans fiche en attente de rapprochement (objectif 3) : identifié par Tricolis, placé, photographié, motivé.
 * Ce n'est pas un colis : il n'entre dans aucune préparation ni livraison tant qu'il n'est pas rapproché.
 */
class ProvisionalPackage extends Model
{
    public const string PENDING = 'pending';

    public const string RECONCILED = 'reconciled';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /** `TRC-P-` et les 8 derniers caractères de l'identifiant tiré sur l'appareil : connu hors ligne, unique. */
    public static function barcodeFor(string $id): string
    {
        return 'TRC-P-'.mb_strtoupper(mb_substr($id, -8));
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['reconciled_at' => 'datetime', 'weight' => 'float', 'length' => 'float', 'width' => 'float', 'height' => 'float', 'version' => 'integer'];
    }

    /** @return BelongsTo<Depot, $this> */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /** @return BelongsTo<Reception, $this> */
    public function reception(): BelongsTo
    {
        return $this->belongsTo(Reception::class, 'reception_id');
    }

    /** @return BelongsTo<Customer, $this> */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'customer_id');
    }

    /** @return BelongsTo<StockLocation, $this> */
    public function location(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'stock_location_id');
    }

    /** @return BelongsTo<Package, $this> */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }
}
