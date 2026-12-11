<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Identity\Models\User;

/**
 * Déclarations d'encaissement du chauffeur : `collections.view` pour lire, `collections.validate` pour valider **et** refuser.
 * Ni création ni modification ici : une déclaration naît sur l'appareil.
 */
class CollectionDeclarationPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'collections.view');
    }

    public function view(User $user, CollectionDeclaration $declaration): bool
    {
        return $this->hasPermission($user, $declaration->organization_id, 'collections.view');
    }

    public function review(User $user, CollectionDeclaration $declaration): bool
    {
        return $this->hasPermission($user, $declaration->organization_id, 'collections.validate');
    }
}
