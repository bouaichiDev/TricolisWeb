<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Fleet\Enums\CouplingType;
use App\Modules\Providers\Models\Provider;
use App\Modules\Types\Models\TypeItem;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Remorque d'une organisation, éventuellement fournie par un tiers.
 *
 * Comme le véhicule, elle porte sa propre organisation : le fournisseur est
 * facultatif.
 */
#[Fillable([
    'organization_id',
    'provider_id',
    'trailer_type_id',
    'code',
    'registration_number',
    'coupling_type',
    'payload_capacity',
    'volume_capacity',
    'pallet_capacity',
    'floor_length_m',
    'length_m',
    'width_m',
    'height_m',
    'gross_weight_kg',
    'status',
    'start_depot_id',
    'end_depot_id',
])]
class Trailer extends Model
{
    use HasFactory;
    use HasUlid;

    public $timestamps = false;

    protected $table = 'trailers';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'payload_capacity' => 'decimal:3',
            'volume_capacity' => 'decimal:4',
            'pallet_capacity' => 'integer',
            'gross_weight_kg' => 'integer',
            'length_m' => 'decimal:2',
            'width_m' => 'decimal:2',
            'height_m' => 'decimal:2',
            'floor_length_m' => 'decimal:2',
            'coupling_type' => CouplingType::class,
        ];
    }

    /**
     * @return BelongsTo<Depot, $this>
     */
    public function startDepot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'start_depot_id');
    }

    /**
     * Dépôt de retour ; nul = retour au dépôt de départ.
     *
     * @return BelongsTo<Depot, $this>
     */
    public function endDepot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'end_depot_id');
    }

    /**
     * @return BelongsTo<Provider, $this>
     */
    public function provider(): BelongsTo
    {
        return $this->belongsTo(Provider::class, 'provider_id');
    }

    /**
     * @return BelongsTo<TypeItem, $this>
     */
    public function trailerType(): BelongsTo
    {
        return $this->belongsTo(TypeItem::class, 'trailer_type_id');
    }

    /**
     * @param  Builder<$this>  $query
     */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
