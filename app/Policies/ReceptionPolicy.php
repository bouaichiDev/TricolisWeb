<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Receptions\Models\Reception;

/**
 * Réceptions : voir, constater, clôturer. Le périmètre par dépôt est appliqué
 * en plus par `ReceptionScope` : la permission seule n'ouvre aucun dépôt.
 */
class ReceptionPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'receptions.view');
    }

    public function check(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'receptions.check');
    }

    public function close(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'receptions.close');
    }
}
