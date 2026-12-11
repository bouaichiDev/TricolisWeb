<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;

/**
 * Lecture d’une ressource à une date : pas de permission propre, la lecture
 * du type de ressource suffit. Les coûts, eux, restent sous `resources.costs.view`.
 */
class ResourceHistoryPolicy extends BaseOrganizationPolicy
{
    public function viewFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, match ($type) {
            ResourceType::Driver => 'drivers.view',
            ResourceType::Vehicle => 'vehicles.view',
            ResourceType::Trailer => 'trailers.view',
            ResourceType::HandlingEquipment => 'handling_equipment.view',
        });
    }
}
