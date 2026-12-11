<?php

declare(strict_types=1);

namespace App\Modules\Collections\Models;

use App\Modules\Documents\Models\Document;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Shared\Database\Concerns\HasUlid;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Ce qu'un chauffeur dit avoir encaissé : ni un paiement, ni une preuve de paiement, tant que le back-office ne l'a pas validé.
 */
#[Fillable([
    'organization_id', 'order_service_collection_id', 'amount', 'currency_code', 'method', 'reference', 'declared_by', 'driver_id',
    'declared_at_device', 'declared_at', 'operation_id', 'status', 'validated_by', 'validated_at', 'rejected_by', 'rejected_at', 'rejection_reason',
])]
class CollectionDeclaration extends Model
{
    use HasUlid;

    protected $table = 'collection_declarations';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'declared_at_device' => 'datetime', 'declared_at' => 'datetime', 'validated_at' => 'datetime', 'rejected_at' => 'datetime'];
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'organization_id');
    }

    /**
     * @return BelongsTo<OrderServiceCollection, $this>
     */
    public function collection(): BelongsTo
    {
        return $this->belongsTo(OrderServiceCollection::class, 'order_service_collection_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function declarer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'declared_by');
    }

    /**
     * @return BelongsTo<Driver, $this>
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'driver_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function validator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'validated_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function rejecter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rejected_by');
    }

    /**
     * Justificatifs (reçu, chèque) envoyés par l'appareil et rattachés par `DocumentLink`.
     *
     * @return BelongsToMany<Document, $this>
     */
    public function documents(): BelongsToMany
    {
        return $this->belongsToMany(Document::class, 'document_links', 'entity_id', 'document_id')
            ->wherePivot('entity_type', MorphMap::COLLECTION_DECLARATION)->orderBy('documents.created_at');
    }

    /**
     * @param  Builder<$this>  $query
     */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
