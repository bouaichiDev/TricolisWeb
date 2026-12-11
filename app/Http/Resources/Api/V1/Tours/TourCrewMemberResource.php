<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Tours;

use App\Modules\Tours\Models\TourCrewMember;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Personne de l'équipage d'une tournée.
 *
 * @mixin TourCrewMember
 */
class TourCrewMemberResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'driverId' => $this->driver_id,
            'name' => $this->driver?->name,
            'role' => $this->role,
            'teamId' => $this->team_id,
        ];
    }
}
