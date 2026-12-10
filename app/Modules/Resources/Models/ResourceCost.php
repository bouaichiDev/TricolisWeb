<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** Coût daté d'une ressource, dans la devise de l'organisation. */
#[Fillable(['organization_id', 'resource_type', 'resource_id', 'cost_type', 'amount', 'currency_code', 'valid_from', 'valid_to', 'created_by', 'created_at'])]
class ResourceCost extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'resource_costs';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'amount' => 'decimal:4',
            'valid_from' => 'date',
            'valid_to' => 'date',
            'created_at' => 'datetime',
        ];
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
