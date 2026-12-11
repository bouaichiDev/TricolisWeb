<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Agencies\Models\Depot;
use App\Modules\DepotFlows\Queries\DepotPickupsDue;
use App\Modules\DepotFlows\Queries\DepotTransferRows;
use App\Modules\DepotFlows\Queries\InventoryRows;
use App\Modules\Mobile\Services\CurrentMobileContext;

/**
 * Les flux de la finalisation du mobile dépôt servis en instantanés : retraits attendus, transferts (au départ et à
 * l'arrivée), inventaires en cours. Chacun selon son droit ; sans droit, une liste vide, qui vide l'appareil.
 */
final readonly class DepotWorkflows
{
    /** Instantané => droits qui l'ouvrent (un seul suffit). */
    private const array RIGHTS = [
        'depotPickups' => ['depot_pickups.handover'],
        // L'arrivée d'un transfert intéresse aussi qui réceptionne, sans pouvoir expédier.
        'depotTransfers' => ['depot_transfers.manage', 'receptions.view'],
        'packageInventories' => ['inventory.count'],
        // Les dépôts de destination proposés à la création d'un transfert, hors ligne compris.
        'transferDepots' => ['depot_transfers.manage'],
    ];

    public function __construct(private DepotPickupsDue $pickups) {}

    /** @return list<string> */
    public static function allowed(CurrentMobileContext $context): array
    {
        return array_keys(array_filter(self::RIGHTS, static fn (array $rights): bool => array_filter($rights, $context->can(...)) !== []));
    }

    /**
     * @param  list<string>  $allowed
     * @return array<string, list<array<string, mixed>>>
     */
    public function snapshot(string $organizationId, string $depotId, array $allowed): array
    {
        $open = static fn (string $key): bool => in_array($key, $allowed, true);

        return [
            'depotPickups' => $open('depotPickups') ? $this->pickups->rows($organizationId, $depotId) : [],
            'depotTransfers' => $open('depotTransfers') ? DepotTransferRows::forDepot($organizationId, $depotId) : [],
            'packageInventories' => $open('packageInventories') ? InventoryRows::forDepot($organizationId, $depotId) : [],
            'transferDepots' => $open('transferDepots') ? Depot::whereHas('agency', static fn ($agency) => $agency->where('organization_id', $organizationId))
                ->whereKeyNot($depotId)->where('status', 'active')->orderBy('name')->get(['id', 'name'])->map(static fn (Depot $depot): array => ['id' => $depot->id, 'name' => $depot->name])->all() : [],
        ];
    }
}
