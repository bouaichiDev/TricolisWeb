<?php

declare(strict_types=1);

namespace App\Policies\Concerns;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;

/**
 * Droit de voir un type de ressource (personnes, véhicules, remorques, engins) : exigé en plus de la permission
 * propre à une donnée de la ressource (coûts, capacités, horaires, indisponibilités), en lecture comme en
 * écriture — on ne modifie pas ce qu’on ne peut pas lire.
 */
trait SeesResourceType
{
    protected function canSeeType(User $user, ResourceType $type, ?string $organizationId): bool
    {
        return $this->hasPermission($user, $organizationId, match ($type) {
            ResourceType::Driver => 'drivers.view',
            ResourceType::Vehicle => 'vehicles.view',
            ResourceType::Trailer => 'trailers.view',
            ResourceType::HandlingEquipment => 'handling_equipment.view',
        });
    }
}
