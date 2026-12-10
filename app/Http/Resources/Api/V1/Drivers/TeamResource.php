<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Drivers;

use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Équipe et ses membres (le responsable en tête).
 *
 * @mixin Team
 */
class TeamResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'organizationId' => $this->organization_id,
            'code' => $this->code,
            'name' => $this->name,
            'status' => $this->status,
            'members' => $this->whenLoaded('members', fn () => $this->members
                ->sortBy(fn (TeamMember $m): string => ($m->role->value === 'lead' ? '0' : '1').$m->driver->name)
                ->values()
                ->map(fn (TeamMember $m): array => [
                    'driverId' => $m->driver_id,
                    'name' => $m->driver->name,
                    'kind' => $m->driver->kind?->value ?? 'driver',
                    'role' => $m->role->value,
                ])->all()),
        ];
    }
}
