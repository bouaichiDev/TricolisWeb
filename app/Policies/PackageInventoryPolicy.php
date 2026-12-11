<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;

/** Flux du dépôt au back-office : lecture par `inventory.view`. */
class PackageInventoryPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'inventory.view');
    }

    /** Valider ou rejeter les écarts : un responsable, jamais l'appareil de comptage. */
    public function decide(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'inventory.validate');
    }
}
