<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;

/** Colis sans fiche : lecture avec les réceptions, rapprochement à part, création du colis avec le droit de création exceptionnelle. */
class ProvisionalPackagePolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'receptions.view');
    }

    public function reconcile(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'packages.reconcile_provisional');
    }

    public function createExceptional(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'packages.create_exceptional');
    }
}
