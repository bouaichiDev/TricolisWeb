<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Services;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Receptions\Models\DepotUser;

/**
 * Les dépôts qu'un utilisateur peut servir dans une organisation.
 *
 * Qui gère les rattachements (`depot_users.manage`) ou possède l'organisation
 * voit tous ses dépôts ; un agent, seulement ceux auxquels le back-office l'a
 * rattaché. Aucun identifiant envoyé par le client n'élargit ce périmètre.
 */
final class DepotAccess
{
    public const string MANAGE = 'depot_users.manage';

    /**
     * @return list<string>
     */
    public function depotIdsFor(User $user, string $organizationId): array
    {
        $membership = OrganizationUser::open()->with('activeRoles.permissions')
            ->where('organization_id', $organizationId)
            ->where('user_id', $user->id)
            ->first();

        if ($membership === null) {
            return [];
        }

        if ($membership->is_owner || $membership->activeRoles->contains(static fn ($role): bool => $role->permissions->contains('code', self::MANAGE))) {
            return Depot::whereHas('agency', static fn ($agency) => $agency->where('organization_id', $organizationId))->pluck('id')->all();
        }

        return DepotUser::where('organization_user_id', $membership->id)->pluck('depot_id')->all();
    }

    public function serves(User $user, string $organizationId, string $depotId): bool
    {
        return in_array($depotId, $this->depotIdsFor($user, $organizationId), true);
    }
}
