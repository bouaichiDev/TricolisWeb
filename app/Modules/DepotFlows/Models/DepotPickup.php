<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Une remise au dépôt d'un service « retrait » (objectif 4) : bénéficiaire, pièce réduite à son type et ses 4
 * derniers caractères, remise complète ou partielle, preuve de livraison sans arrêt.
 */
class DepotPickup extends Model
{
    public const string COMPLETE = 'complete';

    public const string PARTIAL = 'partial';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['picked_up_at' => 'datetime', 'handed_count' => 'integer', 'missing_count' => 'integer'];
    }

    /** @return BelongsTo<Depot, $this> */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /** @return BelongsTo<Order, $this> */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'order_id');
    }

    /** @return BelongsTo<OrderService, $this> */
    public function orderService(): BelongsTo
    {
        return $this->belongsTo(OrderService::class, 'order_service_id');
    }

    /** @return BelongsTo<ProofOfDelivery, $this> */
    public function proof(): BelongsTo
    {
        return $this->belongsTo(ProofOfDelivery::class, 'proof_of_delivery_id');
    }

    /** @return HasMany<DepotPickupPackage, $this> */
    public function lines(): HasMany
    {
        return $this->hasMany(DepotPickupPackage::class, 'depot_pickup_id');
    }
}
