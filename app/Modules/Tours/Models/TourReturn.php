<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Le retour d'une tournée au dépôt, en deux temps : fin du déchargement
 * déclarée par le chauffeur (`submitted_*`), puis rapprochement clos par le
 * dépôt (`reconciled_*`). Le statut de la tournée n'en dépend pas.
 */
#[Fillable([
    'organization_id', 'tour_id', 'depot_id', 'submitted_at', 'submitted_at_device', 'submitted_by', 'submission_reason',
    'reconciled_at', 'reconciled_by', 'reconciliation_reason', 'version',
])]
class TourReturn extends Model
{
    use HasUlid;

    protected $table = 'tour_returns';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var array<string, mixed> */
    protected $attributes = ['version' => 1];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['submitted_at' => 'datetime', 'submitted_at_device' => 'datetime', 'reconciled_at' => 'datetime', 'version' => 'integer'];
    }

    /**
     * @return BelongsTo<Tour, $this>
     */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }

    /**
     * @return HasMany<TourReturnLine, $this>
     */
    public function lines(): HasMany
    {
        return $this->hasMany(TourReturnLine::class, 'tour_return_id');
    }
}
