<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Models\Qualification;
use Illuminate\Auth\Access\Response;

/**
 * Aptitudes : `qualifications.manage` pour les écrire ; la lecture s'ouvre
 * aussi à qui attribue des aptitudes (`resources.qualifications.grant`) et à qui
 * modifie une prestation (`services.update`), qui en liste les exigences.
 */
class QualificationPolicy extends BaseOrganizationPolicy
{
    private const array READ_PERMISSIONS = ['qualifications.manage', 'resources.qualifications.grant', 'services.update'];

    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        foreach (self::READ_PERMISSIONS as $permission) {
            if ($this->hasPermission($user, $organizationId, $permission)) {
                return true;
            }
        }

        return false;
    }

    public function view(User $user, Qualification $qualification): Response|bool
    {
        return $this->viewAny($user, $qualification->organization_id);
    }

    public function create(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'qualifications.manage');
    }

    public function update(User $user, Qualification $qualification): bool
    {
        return $this->create($user, $qualification->organization_id);
    }

    public function delete(User $user, Qualification $qualification): bool
    {
        return $this->create($user, $qualification->organization_id);
    }
}
