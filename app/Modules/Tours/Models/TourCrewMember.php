<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Modules\Drivers\Models\Driver;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Personne de l'équipage d'une tournée (hors chauffeur principal).
 */
#[Fillable(['tour_id', 'driver_id', 'role', 'team_id'])]
class TourCrewMember extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'tour_crew_members';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return BelongsTo<Tour, $this>
     */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }

    /**
     * @return BelongsTo<Driver, $this>
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'driver_id');
    }
}
