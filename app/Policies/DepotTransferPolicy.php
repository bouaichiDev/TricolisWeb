<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;

/** Flux du dépôt au back-office : lecture par `depot_transfers.view`. */
class DepotTransferPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'depot_transfers.view');
    }
}
