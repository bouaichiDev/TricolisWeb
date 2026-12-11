<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Models;

use App\Modules\Identity\Models\User;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Enums\ReceptionCondition;
use App\Modules\Receptions\Enums\ReceptionPresence;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un colis attendu dans une réception, et son constat.
 *
 * Présence et état sont deux dimensions ; `version` permet de refuser le
 * constat d'un agent qui travaillait sur un état périmé.
 */
#[Fillable([
    'reception_id',
    'package_id',
    'presence',
    'condition',
    'status',
    'comment',
    'checked_by',
    'checked_at',
    'version',
])]
class ReceptionPackage extends Model
{
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var array<string, mixed> */
    protected $attributes = ['presence' => 'expected', 'condition' => 'unknown', 'status' => 'pending', 'version' => 1];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'presence' => ReceptionPresence::class,
            'condition' => ReceptionCondition::class,
            'checked_at' => 'datetime',
            'version' => 'integer',
        ];
    }

    /**
     * Le dernier constat fait sur ce colis, toutes réceptions confondues : un lien encore
     * attendu n'est pas un constat. `null` : jamais constaté, ou sans réception.
     */
    public static function latestPresence(string $packageId): ?ReceptionPresence
    {
        return self::where('package_id', $packageId)->where('presence', '!=', ReceptionPresence::EXPECTED->value)
            ->orderByRaw('COALESCE(checked_at, updated_at) DESC')->orderByDesc('id')->value('presence');
    }

    /**
     * @return BelongsTo<Reception, $this>
     */
    public function reception(): BelongsTo
    {
        return $this->belongsTo(Reception::class, 'reception_id');
    }

    /**
     * @return BelongsTo<Package, $this>
     */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class, 'package_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function checker(): BelongsTo
    {
        return $this->belongsTo(User::class, 'checked_by');
    }
}
