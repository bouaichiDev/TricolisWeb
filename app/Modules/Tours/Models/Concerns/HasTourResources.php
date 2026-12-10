<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models\Concerns;

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Ressources attachées à une tournée : ensemble roulant et équipage.
 *
 * @mixin Tour
 */
trait HasTourResources
{
    /**
     * Remorques attelées, dans l'ordre de l'ensemble roulant.
     *
     * @return BelongsToMany<Trailer, $this>
     */
    public function trailers(): BelongsToMany
    {
        return $this->belongsToMany(Trailer::class, 'tour_trailers', 'tour_id', 'trailer_id')
            ->withPivot('position')
            ->orderByPivot('position');
    }

    /**
     * Équipage : les personnes qui accompagnent le chauffeur principal.
     *
     * @return HasMany<TourCrewMember, $this>
     */
    public function crewMembers(): HasMany
    {
        return $this->hasMany(TourCrewMember::class, 'tour_id');
    }

    /**
     * Engins de manutention embarqués : ils occupent de la place, sans en apporter.
     *
     * @return BelongsToMany<HandlingEquipment, $this>
     */
    public function handlingEquipment(): BelongsToMany
    {
        return $this->belongsToMany(HandlingEquipment::class, 'tour_handling_equipment', 'tour_id', 'handling_equipment_id')
            ->orderBy('handling_equipment.code');
    }
}
