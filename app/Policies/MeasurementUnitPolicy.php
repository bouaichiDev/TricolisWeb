<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Models\MeasurementUnit;
use Illuminate\Auth\Access\Response;

/**
 * Unités de mesure : `measurement_units.manage` pour les écrire ; la lecture
 * s’ouvre aussi à qui consulte une ressource qui porte des capacités.
 */
class MeasurementUnitPolicy extends BaseOrganizationPolicy
{
    private const array READ_PERMISSIONS = ['measurement_units.manage', 'qualifications.manage', 'drivers.view', 'vehicles.view', 'trailers.view', 'handling_equipment.view'];

    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        foreach (self::READ_PERMISSIONS as $permission) {
            if ($this->hasPermission($user, $organizationId, $permission)) {
                return true;
            }
        }

        return false;
    }

    public function view(User $user, MeasurementUnit $unit): Response|bool
    {
        return $this->viewAny($user, $unit->organization_id);
    }

    public function create(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'measurement_units.manage');
    }

    public function update(User $user, MeasurementUnit $unit): bool
    {
        return $this->hasPermission($user, $unit->organization_id, 'measurement_units.manage');
    }

    public function delete(User $user, MeasurementUnit $unit): bool
    {
        return $this->hasPermission($user, $unit->organization_id, 'measurement_units.manage');
    }
}
