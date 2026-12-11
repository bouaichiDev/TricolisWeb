<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Models;

use App\Modules\Identity\Models\User;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Config;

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
     * Compte dans le plafond d'appareils d'un compte : non révoqué, et vu depuis moins que la durée d'un jeton. Au-delà,
     * ses jetons ont expiré : un téléphone remplacé rend sa place sans qu'on ait à le révoquer.
     *
     * @param  Builder<MobileDevice>  $query
     */
    public function scopeHoldingPlace(Builder $query): void
    {
        $query->whereNull('revoked_at')->where('last_seen_at', '>=', self::placeHorizon());
    }

    public function holdsPlace(): bool
    {
        return $this->exists && ! $this->isRevoked() && $this->last_seen_at !== null && $this->last_seen_at->gte(self::placeHorizon());
    }

    private static function placeHorizon(): \DateTimeInterface
    {
        $minutes = Config::integer('mobile.token_ttl_minutes', 43200);

        return $minutes > 0 ? now()->subMinutes($minutes) : now()->setTimestamp(0);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
