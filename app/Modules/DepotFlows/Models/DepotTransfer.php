<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Receptions\Models\Reception;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Un transfert de colis d'un dépôt à un autre (objectif 5) : en préparation, expédié, annulé. L'arrivée se
 * constate par les réceptions générées au dépôt d'arrivée ; le transfert est reçu quand elles sont toutes closes.
 */
class DepotTransfer extends Model
{
    public const string PREPARING = 'preparing';

    public const string SHIPPED = 'shipped';

    public const string CANCELLED = 'cancelled';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['shipped_at' => 'datetime', 'cancelled_at' => 'datetime', 'version' => 'integer'];
    }

    /** `TRF-` et les 8 derniers caractères de l'identifiant tiré sur l'appareil : connu hors ligne, unique. */
    public static function referenceFor(string $id): string
    {
        return 'TRF-'.mb_strtoupper(mb_substr($id, -8));
    }

    /** @return BelongsToMany<Reception, $this> */
    public function receptions(): BelongsToMany
    {
        return $this->belongsToMany(Reception::class, 'depot_transfer_receptions', 'depot_transfer_id', 'reception_id');
    }

    /** @return BelongsTo<Depot, $this> */
    public function fromDepot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'from_depot_id');
    }

    /** @return BelongsTo<Depot, $this> */
    public function toDepot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'to_depot_id');
    }

    /** @return HasMany<DepotTransferPackage, $this> */
    public function lines(): HasMany
    {
        return $this->hasMany(DepotTransferPackage::class, 'depot_transfer_id');
    }
}
