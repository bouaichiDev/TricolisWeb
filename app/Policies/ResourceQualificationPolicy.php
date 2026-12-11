<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceQualification;

/**
 * Aptitudes attribuées : la lecture suit le droit de voir la ressource elle-même,
 * l'écriture demande `resources.qualifications.grant`.
 */
class ResourceQualificationPolicy extends BaseOrganizationPolicy
{
    public function viewFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        $permission = match ($type) {
            ResourceType::Driver => 'drivers.view',
            ResourceType::Vehicle => 'vehicles.view',
            ResourceType::Trailer => 'trailers.view',
            ResourceType::HandlingEquipment => 'handling_equipment.view',
        };

        return $this->hasPermission($user, $organizationId, $permission);
    }

    public function grant(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.qualifications.grant');
    }

    public function update(User $user, ResourceQualification $grant): bool
    {
        return $this->grant($user, $grant->organization_id);
    }

    public function delete(User $user, ResourceQualification $grant): bool
    {
        return $this->grant($user, $grant->organization_id);
    }
}
