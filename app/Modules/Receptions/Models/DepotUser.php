<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Rattachement d'un membre de l'organisation à un dépôt, écrit au back-office.
 */
#[Fillable(['organization_user_id', 'depot_id'])]
class DepotUser extends Model
{
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return BelongsTo<OrganizationUser, $this>
     */
    public function membership(): BelongsTo
    {
        return $this->belongsTo(OrganizationUser::class, 'organization_user_id');
    }

    /**
     * @return BelongsTo<Depot, $this>
     */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }
}
