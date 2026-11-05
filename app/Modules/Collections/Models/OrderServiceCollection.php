<?php

declare(strict_types=1);

namespace App\Modules\Collections\Models;

use App\Modules\Identity\Models\User;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Organizations\Models\Organization;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Ce qu'il faut encaisser sur un service (au plus un). Le statut reflète les montants (`CollectionStatus`),
 * mais seuls ceux-ci disent ce qui est réglé (`CollectionTotals`).
 */
#[Fillable(['organization_id', 'order_service_id', 'expected_amount', 'currency_code', 'beneficiary', 'reference', 'status', 'created_by'])]
class OrderServiceCollection extends Model
{
    use HasUlid;

    protected $table = 'order_service_collections';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['expected_amount' => 'decimal:2'];
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'organization_id');
    }

    /**
     * @return BelongsTo<OrderService, $this>
     */
    public function orderService(): BelongsTo
    {
        return $this->belongsTo(OrderService::class, 'order_service_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Dans l'ordre des gestes : une liste stable d'une synchronisation à l'autre (`SnapshotEtag`).
     *
     * @return HasMany<CollectionDeclaration, $this>
     */
    public function declarations(): HasMany
    {
        return $this->hasMany(CollectionDeclaration::class, 'order_service_collection_id')->orderBy('declared_at')->orderBy('id');
    }

    /**
     * @param  Builder<$this>  $query
     */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
