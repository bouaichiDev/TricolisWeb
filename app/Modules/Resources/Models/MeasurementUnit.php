<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Modules\Resources\Enums\UnitDimension;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Unité de mesure d'une organisation : cinq unités système, les autres sont les siennes. */
#[Fillable(['organization_id', 'code', 'name', 'symbol', 'dimension', 'is_system', 'status'])]
class MeasurementUnit extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'measurement_units';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, mixed> */
    protected function casts(): array
    {
        return ['dimension' => UnitDimension::class, 'is_system' => 'boolean'];
    }

    /** @return HasMany<ResourceCapacity, $this> */
    public function capacities(): HasMany
    {
        return $this->hasMany(ResourceCapacity::class, 'unit_id');
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
