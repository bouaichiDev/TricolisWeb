<?php

declare(strict_types=1);

namespace App\Modules\Packages\Models;

use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Orders\Models\OrderService;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Services\AnomalyStockHold;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Concerns\HasAlternativeBarcodes;
use App\Modules\Tracking\Models\Concerns\TracksStatusChanges;
use App\Modules\Types\Models\TypeItem;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * Colis d'une commande, éventuellement imbriqué dans un colis parent
 * (`Order 1 *-- 0..* Package`, `Package 0..1 --> 0..* Package`).
 */
#[Fillable([
    'order_id',
    'parent_package_id',
    'package_type_id',
    'grouping_type_id',
    'current_stock_location_id',
    'barcode',
    'reference',
    'description',
    'quantity',
    'weight',
    'volume',
    'length',
    'width',
    'height',
    'status',
])]
class Package extends Model
{
    use HasAlternativeBarcodes, HasFactory;
    use HasUlid;
    use TracksStatusChanges;

    /**
     * Profondeur maximale de l'imbrication.
     *
     * Le diagramme n'en fixe aucune ; cette limite protège des arbres
     * pathologiques et borne le coût du chargement récursif.
     */
    public const int MAX_DEPTH = 5;

    public $timestamps = true;

    protected $table = 'packages';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:3',
            'weight' => 'decimal:3',
            'volume' => 'decimal:4',
            'length' => 'decimal:3',
            'width' => 'decimal:3',
            'height' => 'decimal:3',
        ];
    }

    /**
     * @return BelongsTo<Order, $this>
     */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'order_id');
    }

    /**
     * @return BelongsTo<Package, $this>
     */
    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_package_id');
    }

    /**
     * @return HasMany<Package, $this>
     */
    public function children(): HasMany
    {
        return $this->hasMany(self::class, 'parent_package_id');
    }

    /**
     * @return BelongsTo<TypeItem, $this>
     */
    public function packageType(): BelongsTo
    {
        return $this->belongsTo(TypeItem::class, 'package_type_id');
    }

    /**
     * @return BelongsTo<TypeItem, $this>
     */
    public function groupingType(): BelongsTo
    {
        return $this->belongsTo(TypeItem::class, 'grouping_type_id');
    }

    /**
     * @return HasMany<PackageOrderLine, $this>
     */
    public function packageOrderLines(): HasMany
    {
        return $this->hasMany(PackageOrderLine::class, 'package_id');
    }

    /**
     * @return BelongsToMany<OrderLine, $this>
     */
    public function orderLines(): BelongsToMany
    {
        return $this->belongsToMany(OrderLine::class, 'package_order_lines', 'package_id', 'order_line_id')
            ->withPivot(['id', 'quantity']);
    }

    /**
     * @return HasMany<PackageAnomaly, $this>
     */
    public function anomalies(): HasMany
    {
        return $this->hasMany(PackageAnomaly::class, 'package_id');
    }

    /**
     * L'anomalie non résolue la plus récente, s'il y en a une.
     *
     * @return HasOne<PackageAnomaly, $this>
     */
    public function currentAnomaly(): HasOne
    {
        return $this->hasOne(PackageAnomaly::class, 'package_id')->whereIn('status', AnomalyCodes::unresolved())->latest('opened_at');
    }

    /**
     * La régularisation qui retient encore ce colis hors du stock : aucune anomalie n'est plus
     * ouverte, mais il reste en anomalie tant qu'une « réapparu » n'a pas été retrouvée.
     *
     * @return HasOne<PackageAnomaly, $this>
     */
    public function regularizedHold(): HasOne
    {
        return $this->hasOne(PackageAnomaly::class, 'package_id')->where(AnomalyStockHold::regularizedHolds(...))->latest('resolved_at');
    }

    /**
     * Services qui traitent ce colis — plusieurs : livraison puis montage.
     *
     * @return BelongsToMany<OrderService, $this>
     */
    public function orderServices(): BelongsToMany
    {
        return $this->belongsToMany(OrderService::class, 'order_service_packages', 'package_id', 'order_service_id')
            ->withPivot(['id', 'quantity', 'status']);
    }
}
