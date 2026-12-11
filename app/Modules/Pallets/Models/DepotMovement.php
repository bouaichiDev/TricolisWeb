<?php

declare(strict_types=1);

namespace App\Modules\Pallets\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;

/**
 * Un mouvement physique au dépôt, écrit une fois : colis placé, mis sur palette ou retiré, palette créée,
 * placée ou démontée. C'est l'historique des placements (docs/depot/palettes-emplacements-dashboard.md).
 */
class DepotMovement extends Model
{
    use HasUlid;

    public const string PACKAGE_STORED = 'package_stored';

    public const string PACKAGE_PALLETIZED = 'package_palletized';

    public const string PACKAGE_UNPALLETIZED = 'package_unpalletized';

    public const string PALLET_CREATED = 'pallet_created';

    public const string PALLET_STORED = 'pallet_stored';

    public const string PALLET_DISMANTLED = 'pallet_dismantled';

    /** Colis remis au client au dépôt (retrait, objectif 4). */
    public const string PACKAGE_PICKED_UP = 'package_picked_up';

    /** Colis expédié vers un autre dépôt (transfert, objectif 5). */
    public const string PACKAGE_TRANSFERRED_OUT = 'package_transferred_out';

    public const ?string UPDATED_AT = null;

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['occurred_at' => 'datetime'];
    }
}
