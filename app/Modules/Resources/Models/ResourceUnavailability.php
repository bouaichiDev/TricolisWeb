<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Modules\Types\Models\TypeItem;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Indisponibilité exceptionnelle d'une ressource ; bornes en UTC (le fuseau applicatif est UTC). */
#[Fillable(['organization_id', 'resource_type', 'resource_id', 'starts_at', 'ends_at', 'reason_id', 'comment', 'created_by', 'created_at', 'cancelled_by', 'cancelled_at'])]
class ResourceUnavailability extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'resource_unavailabilities';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime', 'created_at' => 'datetime', 'cancelled_at' => 'datetime'];
    }

    /** @return BelongsTo<TypeItem, $this> */
    public function reason(): BelongsTo
    {
        return $this->belongsTo(TypeItem::class, 'reason_id');
    }

    public function isCancelled(): bool
    {
        return $this->cancelled_at !== null;
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
