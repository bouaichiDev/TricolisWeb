<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Services;

use App\Modules\Organizations\Models\OrganizationUser;
use App\Shared\Enums\OrganizationStatus;
use App\Shared\Enums\UserStatus;

/**
 * Qui peut utiliser l'application, et dans quel espace.
 *
 * Les espaces viennent des permissions du RBAC existant :
 * `mobile.depot.access` (rôle `DEPOT_AGENT`) ouvre l'espace Dépôt,
 * `mobile.driver.access` (rôle `driver`) l'espace Chauffeur — ce dernier
 * seulement si une fiche chauffeur est liée au compte. Appartenance active et
 * organisation ouverte sont exigées, à la connexion comme à chaque requête.
 */
final class MobileAccess
{
    public const string DEPOT = 'mobile.depot.access';

    public const string DRIVER = 'mobile.driver.access';

    /** @var list<OrganizationStatus> */
    private const array CLOSED = [OrganizationStatus::SUSPENDED, OrganizationStatus::CLOSED];

    /**
     * @return list<string>
     */
    public function permissionsFor(OrganizationUser $membership): array
    {
        $membership->loadMissing('roles.permissions');

        $codes = $membership->roles
            ->filter(static fn ($role): bool => $role->status === 'active' || $role->status === null)
            ->flatMap(static fn ($role) => $role->permissions->pluck('code'));

        // Le propriétaire ouvre toujours l'application ; ses droits métier, eux, viennent de ses rôles. Contrairement
        // au back-office (où il passe outre les permissions), sur mobile un propriétaire sans rôle ne constate ni ne clôture.
        return $codes->merge($membership->is_owner ? [self::DEPOT, self::DRIVER] : [])->unique()->values()->all();
    }

    public function isOpen(OrganizationUser $membership): bool
    {
        $membership->loadMissing('organization');

        return $membership->status === UserStatus::ACTIVE
            && $membership->organization !== null
            && ! in_array($membership->organization->status, self::CLOSED, true);
    }

    /**
     * @param  list<string>  $permissions
     */
    public function hasMobileAccess(array $permissions): bool
    {
        return in_array(self::DEPOT, $permissions, true) || in_array(self::DRIVER, $permissions, true);
    }
}
