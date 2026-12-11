<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Attribution d'une aptitude à une ressource, avec niveau, valeur et période de validité. */
#[Fillable(['organization_id', 'resource_type', 'resource_id', 'qualification_id', 'level', 'value', 'valid_from', 'valid_to', 'created_by', 'created_at'])]
class ResourceQualification extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'resource_qualifications';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'value' => 'decimal:3',
            'level' => 'integer',
            'valid_from' => 'date',
            'valid_to' => 'date',
            'created_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Qualification, $this> */
    public function qualification(): BelongsTo
    {
        return $this->belongsTo(Qualification::class, 'qualification_id');
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
