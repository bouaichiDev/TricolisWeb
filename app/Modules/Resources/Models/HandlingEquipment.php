<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Types\Models\TypeItem;
use App\Shared\Database\Concerns\HasUlid;
use Database\Factories\Modules\Resources\Models\HandlingEquipmentFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Engin de manutention (transpalette, gerbeur, monte-charge...).
 *
 * Il n'apporte aucune capacité : embarqué sur une tournée, il occupe de la
 * place dans le véhicule (poids, volume, plancher).
 */
#[Fillable([
    'organization_id',
    'depot_id',
    'handling_type_id',
    'code',
    'name',
    'serial_number',
    'weight_kg',
    'occupied_volume_m3',
    'occupied_floor_m',
    'status',
])]
class HandlingEquipment extends Model
{
    /** @use HasFactory<HandlingEquipmentFactory> */
    use HasFactory;

    use HasUlid;

    public $timestamps = false;

    protected $table = 'handling_equipment';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'weight_kg' => 'integer',
            'occupied_volume_m3' => 'decimal:4',
            'occupied_floor_m' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<TypeItem, $this> */
    public function handlingType(): BelongsTo
    {
        return $this->belongsTo(TypeItem::class, 'handling_type_id');
    }

    /** @return BelongsTo<Depot, $this> */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
