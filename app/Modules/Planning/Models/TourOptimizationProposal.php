<?php

declare(strict_types=1);

namespace App\Modules\Planning\Models;

use App\Modules\Tours\Models\Tour;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Proposition d'ordre des arrêts, calculée sur une empreinte de tournée (`base_hash`).
 * Statuts : `pending`, `accepted`, `superseded`.
 */
#[Fillable([
    'organization_id',
    'tour_id',
    'base_hash',
    'provider',
    'status',
    'current_sequence',
    'proposed_sequence',
    'current_metrics',
    'proposed_metrics',
    'gains',
    'locked_stop_ids',
    'expires_at',
    'created_by',
    'accepted_by',
    'accepted_at',
])]
class TourOptimizationProposal extends Model
{
    use HasUlid;

    public const string PENDING = 'pending';

    public const string ACCEPTED = 'accepted';

    public const string SUPERSEDED = 'superseded';

    protected $table = 'tour_optimization_proposals';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'current_sequence' => 'array',
            'proposed_sequence' => 'array',
            'current_metrics' => 'array',
            'proposed_metrics' => 'array',
            'gains' => 'array',
            'locked_stop_ids' => 'array',
            'expires_at' => 'immutable_datetime',
            'accepted_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<Tour, $this> */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }
}
