<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Models;

use App\Modules\Identity\Models\User;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Une note du journal d'enquête. Elle ne se modifie pas : une précision est une
 * nouvelle note, l'enquête se relit dans l'ordre où elle s'est faite.
 */
#[Fillable(['package_anomaly_id', 'author_id', 'note', 'created_at'])]
class PackageAnomalyNote extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'package_anomaly_notes';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    /** @return BelongsTo<PackageAnomaly, $this> */
    public function anomaly(): BelongsTo
    {
        return $this->belongsTo(PackageAnomaly::class, 'package_anomaly_id');
    }

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }
}
