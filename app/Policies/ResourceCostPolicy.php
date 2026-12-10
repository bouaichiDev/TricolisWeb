<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCost;

/**
 * Coûts des ressources : la lecture et l’écriture demandent `resources.costs.view`
 * ou `resources.costs.manage` ET le droit de voir le type de ressource.
 */
class ResourceCostPolicy extends BaseOrganizationPolicy
{
    public function viewFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.costs.view')
            && $this->canSeeType($user, $type, $organizationId);
    }

    /** Coût estimé d’une tournée : pas de type de ressource à lire, seulement la permission des coûts. */
    public function viewEstimate(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.costs.view');
    }

    public function manageFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.costs.manage')
            && $this->canSeeType($user, $type, $organizationId);
    }

    public function update(User $user, ResourceCost $cost): bool
    {
        return $this->manageFor($user, ResourceType::from($cost->resource_type), $cost->organization_id);
    }

    public function delete(User $user, ResourceCost $cost): bool
    {
        return $this->update($user, $cost);
    }

    private function canSeeType(User $user, ResourceType $type, ?string $organizationId): bool
    {
        return $this->hasPermission($user, $organizationId, match ($type) {
            ResourceType::Driver => 'drivers.view',
            ResourceType::Vehicle => 'vehicles.view',
            ResourceType::Trailer => 'trailers.view',
            ResourceType::HandlingEquipment => 'handling_equipment.view',
        });
    }
}
