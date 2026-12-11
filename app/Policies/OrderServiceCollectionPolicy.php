<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Identity\Models\User;

/**
 * Encaissements attendus : `collections.view` pour lire, `collections.manage` pour fixer l'attendu d'un service.
 * Déclarer appartient au seul chauffeur, depuis l'application (`collections.declare`).
 */
class OrderServiceCollectionPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'collections.view');
    }

    public function view(User $user, OrderServiceCollection $collection): bool
    {
        return $this->hasPermission($user, $collection->organization_id, 'collections.view');
    }

    public function manage(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'collections.manage');
    }
}
