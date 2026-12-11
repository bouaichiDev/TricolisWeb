<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Modules\Resources\Enums\QualificationKind;
use App\Modules\Resources\Enums\QualificationTarget;
use App\Shared\Database\Concerns\HasUlid;
use Database\Factories\Modules\Resources\Models\QualificationFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Aptitude d'une organisation : permis, habilitation ou équipement attribuable à une ressource. */
#[Fillable(['organization_id', 'code', 'name', 'kind', 'target', 'max_level', 'value_unit_id', 'is_system', 'status'])]
class Qualification extends Model
{
    /** @use HasFactory<QualificationFactory> */
    use HasFactory;

    use HasUlid;

    public $timestamps = false;

    protected $table = 'qualifications';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, mixed> */
    protected function casts(): array
    {
        return [
            'kind' => QualificationKind::class,
            'target' => QualificationTarget::class,
            'max_level' => 'integer',
            'is_system' => 'boolean',
        ];
    }

    /** @return BelongsTo<MeasurementUnit, $this> */
    public function valueUnit(): BelongsTo
    {
        return $this->belongsTo(MeasurementUnit::class, 'value_unit_id');
    }

    /** @return HasMany<ResourceQualification, $this> */
    public function grants(): HasMany
    {
        return $this->hasMany(ResourceQualification::class, 'qualification_id');
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
