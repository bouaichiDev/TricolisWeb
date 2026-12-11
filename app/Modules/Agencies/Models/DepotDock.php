<?php

declare(strict_types=1);

namespace App\Modules\Agencies\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un quai de dépôt (écart 9) : code unique dans le dépôt, nom, statut. Actif, il se propose
 * à la fin de préparation d'une tournée ; inactif, il reste visible sur les préparations passées.
 */
class DepotDock extends Model
{
    use HasUlid;

    public const string ACTIVE = 'active';

    public const string INACTIVE = 'inactive';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = ['id'];

    /**
     * @return BelongsTo<Depot, $this>
     */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /**
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('status', self::ACTIVE);
    }
}
