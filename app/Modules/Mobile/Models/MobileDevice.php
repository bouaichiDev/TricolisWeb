<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Models;

use App\Modules\Identity\Models\User;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un appareil mobile enregistré à la connexion, révocable au back-office.
 */
#[Fillable([
    'user_id',
    'organization_id',
    'device_uid',
    'name',
    'platform',
    'app_version',
    'last_seen_at',
    'revoked_at',
])]
class MobileDevice extends Model
{
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['last_seen_at' => 'datetime', 'revoked_at' => 'datetime'];
    }

    public function isRevoked(): bool
    {
        return $this->revoked_at !== null;
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
