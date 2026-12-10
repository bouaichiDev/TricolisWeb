<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Capacité d'une ressource dans une unité, éventuellement bornée dans le temps. */
#[Fillable(['organization_id', 'resource_type', 'resource_id', 'unit_id', 'value', 'level', 'valid_from', 'valid_to', 'created_by', 'created_at'])]
class ResourceCapacity extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'resource_capacities';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'value' => 'decimal:4',
            'level' => 'integer',
            'valid_from' => 'date',
            'valid_to' => 'date',
            'created_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<MeasurementUnit, $this> */
    public function unit(): BelongsTo
    {
        return $this->belongsTo(MeasurementUnit::class, 'unit_id');
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
