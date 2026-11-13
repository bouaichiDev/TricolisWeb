<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Models;

use App\Modules\Identity\Models\User;
use App\Modules\Receptions\Support\ExceptionCodes;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un code scanné au dépôt hors de la réception (« colis inconnu ») : signalé par
 * l'agent, traité au back-office. Ne crée jamais de colis ni de lien. `open_guard`
 * tient l'unicité « une ouverte par réception et par code » (voir la migration).
 */
class ReceptionException extends Model
{
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['reported_at' => 'datetime', 'resolved_at' => 'datetime'];
    }

    protected static function booted(): void
    {
        static::saving(static function (self $exception): void {
            $exception->open_guard = $exception->status === ExceptionCodes::open() ? 1 : null;
        });
    }

    public function isOpen(): bool
    {
        return $this->status === ExceptionCodes::open();
    }

    /**
     * @return BelongsTo<Reception, $this>
     */
    public function reception(): BelongsTo
    {
        return $this->belongsTo(Reception::class, 'reception_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function reporter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reported_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function resolver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }
}
