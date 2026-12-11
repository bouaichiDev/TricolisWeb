<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un colis d'un retour de tournée : le scan de déchargement du chauffeur
 * (`unload_*`), puis la confirmation physique du dépôt (`confirm_*`,
 * emplacement). L'un sans l'autre, ou deux états différents, est un écart.
 * Sans confirmation sur un retour clos, le colis n'a pas été retrouvé.
 *
 * Elle décrit le dernier cycle : un colis rechargé sur la même tournée repart
 * d'une ligne vide (`NO_UNLOAD`, `NO_CONFIRMATION`), l'historique reste à l'audit.
 */
#[Fillable([
    'tour_return_id', 'order_service_package_id', 'package_id',
    'unloaded_at', 'unloaded_at_device', 'unloaded_by', 'unload_condition', 'unload_reason',
    'confirmed_at', 'confirmed_at_device', 'confirmed_by', 'confirm_condition', 'confirm_reason', 'stock_location_id',
])]
class TourReturnLine extends Model
{
    use HasUlid;

    /** @var array<string, null> */
    public const array NO_UNLOAD = ['unloaded_at' => null, 'unloaded_at_device' => null, 'unloaded_by' => null, 'unload_condition' => null, 'unload_reason' => null];

    /** @var array<string, null> */
    public const array NO_CONFIRMATION = ['confirmed_at' => null, 'confirmed_at_device' => null, 'confirmed_by' => null, 'confirm_condition' => null, 'confirm_reason' => null, 'stock_location_id' => null];

    protected $table = 'tour_return_lines';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['unloaded_at' => 'datetime', 'unloaded_at_device' => 'datetime', 'confirmed_at' => 'datetime', 'confirmed_at_device' => 'datetime'];
    }

    /**
     * @return BelongsTo<TourReturn, $this>
     */
    public function tourReturn(): BelongsTo
    {
        return $this->belongsTo(TourReturn::class, 'tour_return_id');
    }

    /**
     * @return BelongsTo<OrderServicePackage, $this>
     */
    public function orderServicePackage(): BelongsTo
    {
        return $this->belongsTo(OrderServicePackage::class, 'order_service_package_id');
    }

    /**
     * L'emplacement où le dépôt a rangé le colis à la confirmation.
     *
     * @return BelongsTo<StockLocation, $this>
     */
    public function stockLocation(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'stock_location_id');
    }

    /**
     * @return BelongsTo<Package, $this>
     */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }
}
