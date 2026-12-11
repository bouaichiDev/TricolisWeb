<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Modules\Agencies\Models\DepotDock;
use App\Modules\Identity\Models\User;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * La fin de préparation d'une tournée (écart 9) : quand, par qui, à quel quai, avec quel reste
 * à préparer. Une ligne par tournée ; terminer à nouveau (autre quai) la met à jour, audité.
 */
class TourPreparation extends Model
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
        return ['finished_at' => 'datetime', 'remaining_count' => 'integer', 'version' => 'integer'];
    }

    /**
     * @return BelongsTo<Tour, $this>
     */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }

    /**
     * @return BelongsTo<DepotDock, $this>
     */
    public function dock(): BelongsTo
    {
        return $this->belongsTo(DepotDock::class, 'depot_dock_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function finisher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'finished_by');
    }
}
