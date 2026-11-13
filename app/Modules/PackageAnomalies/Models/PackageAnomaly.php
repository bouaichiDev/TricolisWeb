<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Identity\Models\User;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tracking\Models\Concerns\TracksStatusChanges;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Une anomalie de colis (`Package 1 -- 0..* PackageAnomaly`). Sa ligne est la source
 * de vérité : un colis introuvable ne sort jamais du stock comptable parce qu'elle
 * existe. Cycle de vie du référentiel (`package_anomaly`) :
 * ouverte → en enquête → retrouvée | régularisée, avec « en attente d'approbation »
 * entre l'enquête et la régularisation quand un stock est à corriger. Retrouvée ou
 * régularisée, elle est définitive.
 *
 * `TracksStatusChanges` : une étape de suivi se publie si, et seulement si,
 * l'organisation l'a décrite (`tracking_event_definitions`, source `package_anomaly`).
 */
#[Fillable([
    'organization_id', 'package_id', 'order_service_package_id', 'tour_id', 'tour_return_line_id', 'depot_id', 'anomaly_type', 'status', 'source',
    'opened_by', 'opened_at', 'reason', 'resolved_by', 'resolved_at', 'resolution', 'stock_location_id', 'version',
])]
class PackageAnomaly extends Model
{
    use HasUlid;
    use TracksStatusChanges;

    public const string SOURCE_TOUR_RETURN = 'tour_return';

    public const string SOURCE_MANUAL = 'manual';

    /** Ouverte par un constat « endommagé » à la réception camion (écart 3). */
    public const string SOURCE_RECEPTION = 'reception';

    protected $table = 'package_anomalies';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var array<string, mixed> */
    protected $attributes = ['version' => 1];

    /**
     * La garde d'unicité suit le statut, à chaque écriture : voir la migration.
     */
    protected static function booted(): void
    {
        static::saving(static function (self $anomaly): void {
            $anomaly->unresolved_guard = AnomalyCodes::isFinal((string) $anomaly->status) ? null : 1;
        });
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['opened_at' => 'datetime', 'resolved_at' => 'datetime', 'version' => 'integer'];
    }

    public function isFinal(): bool
    {
        return AnomalyCodes::isFinal((string) $this->status);
    }

    /**
     * La commande du colis : ce que `PublishTrackingEvent` lit pour rattacher l'étape.
     *
     * @return Attribute<string|null, never>
     */
    protected function orderId(): Attribute
    {
        return Attribute::get(fn (): ?string => $this->package?->order_id);
    }

    /** @return BelongsTo<Package, $this> */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }

    /** @return BelongsTo<OrderServicePackage, $this> */
    public function servicePackage(): BelongsTo
    {
        return $this->belongsTo(OrderServicePackage::class, 'order_service_package_id');
    }

    /** @return BelongsTo<Tour, $this> */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }

    /** @return BelongsTo<TourReturnLine, $this> */
    public function returnLine(): BelongsTo
    {
        return $this->belongsTo(TourReturnLine::class, 'tour_return_line_id');
    }

    /** @return BelongsTo<Depot, $this> */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /** @return BelongsTo<StockLocation, $this> */
    public function stockLocation(): BelongsTo
    {
        return $this->belongsTo(StockLocation::class, 'stock_location_id');
    }

    /** @return BelongsTo<User, $this> */
    public function opener(): BelongsTo
    {
        return $this->belongsTo(User::class, 'opened_by');
    }

    /** @return BelongsTo<User, $this> */
    public function resolver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }

    /** @return HasMany<PackageAnomalyNote, $this> */
    public function notes(): HasMany
    {
        return $this->hasMany(PackageAnomalyNote::class, 'package_anomaly_id');
    }

    /** @return HasMany<PackageAnomalyAdjustment, $this> */
    public function adjustments(): HasMany
    {
        return $this->hasMany(PackageAnomalyAdjustment::class, 'package_anomaly_id');
    }
}
