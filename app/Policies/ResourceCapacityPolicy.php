<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Policies\Concerns\SeesResourceType;

/**
 * Capacités des ressources : la lecture suit le droit de voir la ressource
 * elle-même, l’écriture demande `resources.capacities.manage` ET ce même droit.
 */
class ResourceCapacityPolicy extends BaseOrganizationPolicy
{
    use SeesResourceType;

    public function viewFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        return $this->canSeeType($user, $type, $organizationId);
    }

    public function manageFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.capacities.manage')
            && $this->canSeeType($user, $type, $organizationId);
    }

    public function update(User $user, ResourceCapacity $capacity): bool
    {
        return $this->manageFor($user, ResourceType::from($capacity->resource_type), $capacity->organization_id);
    }

    public function delete(User $user, ResourceCapacity $capacity): bool
    {
        return $this->update($user, $capacity);
    }
}
