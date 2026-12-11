<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;
use App\Policies\Concerns\SeesResourceType;

/**
 * Horaires de travail : la lecture demande `resources.availability.view` ET
 * le droit de voir le type de ressource ; l'écriture `resources.availability.manage`
 * ET ce même droit.
 */
class ResourceWorkSchedulePolicy extends BaseOrganizationPolicy
{
    use SeesResourceType;

    public function viewFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.availability.view')
            && $this->canSeeType($user, $type, $organizationId);
    }

    public function manageFor(User $user, ResourceType $type, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'resources.availability.manage')
            && $this->canSeeType($user, $type, $organizationId);
    }
}
