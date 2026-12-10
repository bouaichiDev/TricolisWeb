<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;

/**
 * Horaires de travail : la lecture demande `resources.availability.view` ET
 * le droit de voir le type de ressource ; l'écriture `resources.availability.manage`.
 */
class ResourceWorkSchedulePolicy extends BaseOrganizationPolicy
{
    public function viewFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        $permission = match ($type) {
            ResourceType::Driver => 'drivers.view',
            ResourceType::Vehicle => 'vehicles.view',
            ResourceType::Trailer => 'trailers.view',
            ResourceType::HandlingEquipment => 'handling_equipment.view',
        };

        return $this->hasPermission($user, $organizationId, 'resources.availability.view')
            && $this->hasPermission($user, $organizationId, $permission);
    }

    public function manage(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.availability.manage');
    }
}
