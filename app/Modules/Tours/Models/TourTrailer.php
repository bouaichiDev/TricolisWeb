<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Modules\Fleet\Models\Trailer;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Remorque attelée à une tournée, à sa position dans l'ensemble roulant.
 */
#[Fillable(['tour_id', 'trailer_id', 'position'])]
class TourTrailer extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'tour_trailers';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    /**
     * @return BelongsTo<Tour, $this>
     */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }

    /**
     * @return BelongsTo<Trailer, $this>
     */
    public function trailer(): BelongsTo
    {
        return $this->belongsTo(Trailer::class, 'trailer_id');
    }
}
