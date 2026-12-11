<?php

declare(strict_types=1);

namespace App\Modules\Packages\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Un code-barres alternatif d'un colis (code externe) : actif, il désigne ce colis à chaque scan. */
class PackageBarcode extends Model
{
    use HasUlid;

    public const string ACTIVE = 'active';

    public const string INACTIVE = 'inactive';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['deactivated_at' => 'datetime'];
    }

    /**
     * @return BelongsTo<Package, $this>
     */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }
}
