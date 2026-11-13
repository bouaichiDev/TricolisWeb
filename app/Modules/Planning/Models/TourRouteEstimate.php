<?php

declare(strict_types=1);

namespace App\Modules\Planning\Models;

use App\Modules\Tours\Models\Tour;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Horaire estimé d'une tournée, rangé le temps permis (`expires_at`), jamais au-delà.
 *
 * Valable tant que `inputs_hash` égale l'empreinte courante des entrées, que
 * `stale_at` est nul et que `expires_at` n'est pas passé.
 */
#[Fillable([
    'organization_id',
    'tour_id',
    'inputs_hash',
    'provider',
    'complete',
    'summary',
    'stops',
    'breaks',
    'endpoints',
    'alerts',
    'geometry',
    'computed_at',
    'expires_at',
    'stale_at',
])]
class TourRouteEstimate extends Model
{
    use HasUlid;

    protected $table = 'tour_route_estimates';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'complete' => 'boolean',
            'summary' => 'array',
            'stops' => 'array',
            'breaks' => 'array',
            'endpoints' => 'array',
            'alerts' => 'array',
            'geometry' => 'array',
            'computed_at' => 'immutable_datetime',
            'expires_at' => 'immutable_datetime',
            'stale_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<Tour, $this> */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }

    public function expired(): bool
    {
        return $this->expires_at->isPast();
    }
}
