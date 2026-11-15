<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Actions;

use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Shared\Enums\RoleScope;

/**
 * Pose les rôles de l'application mobile d'une organisation : sans eux, aucun
 * compte n'y entre. Idempotent, comme `ProvisionProviderPortalRoles`.
 *
 * Le chauffeur n'ouvre rien au back-office : seulement l'espace chauffeur de
 * l'application, où il déclare aussi ce qu'il encaisse (le back-office le valide).
 * L'agent de dépôt constate les réceptions, range les colis, prépare les tournées
 * de ses dépôts et réceptionne leurs retours ; clôturer une réception reste à
 * l'encadrement.
 */
final readonly class ProvisionMobileRoles
{
    public const string DRIVER_CODE = 'driver';

    public const string DEPOT_AGENT_CODE = 'DEPOT_AGENT';

    private const array ROLES = [
        self::DRIVER_CODE => ['name' => 'Chauffeur', 'permissions' => ['mobile.driver.access', 'collections.declare']],
        self::DEPOT_AGENT_CODE => [
            'name' => 'Agent de dépôt',
            'permissions' => ['receptions.view', 'receptions.check', 'packages.store', 'pallets.manage', 'package_barcodes.manage', 'stock_locations.view', 'stock_locations.create', 'stock_locations.update', 'tours.prepare', 'tours.receive_returns', 'depot_pickups.handover', 'depot_transfers.manage', 'inventory.count', 'mobile.depot.access'],
        ],
    ];

    public function execute(string $organizationId): void
    {
        foreach (self::ROLES as $code => $definition) {
            $role = Role::firstOrCreate(
                ['organization_id' => $organizationId, 'code' => $code],
                ['name' => $definition['name'], 'scope' => RoleScope::ORGANIZATION->value, 'is_system' => true, 'status' => 'active'],
            );

            foreach (Permission::whereIn('code', $definition['permissions'])->pluck('id') as $permissionId) {
                RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => $permissionId]);
            }
        }
    }
}
