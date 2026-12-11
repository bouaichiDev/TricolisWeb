<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Models\HandlingEquipment;

/** L'engin porte son organisation : la permission s'évalue dessus. */
class HandlingEquipmentPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'handling_equipment.view');
    }

    public function view(User $user, HandlingEquipment $equipment): bool
    {
        return $this->hasPermission($user, $equipment->organization_id, 'handling_equipment.view');
    }

    public function create(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'handling_equipment.create');
    }

    public function update(User $user, HandlingEquipment $equipment): bool
    {
        return $this->hasPermission($user, $equipment->organization_id, 'handling_equipment.update');
    }

    public function delete(User $user, HandlingEquipment $equipment): bool
    {
        return $this->hasPermission($user, $equipment->organization_id, 'handling_equipment.delete');
    }
}
