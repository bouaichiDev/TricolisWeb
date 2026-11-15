<?php

declare(strict_types=1);

namespace App\Modules\Pallets\Services;

use App\Modules\Pallets\Models\DepotMovement;
use App\Shared\Support\AuditContext;

/** Écrit un mouvement de l'historique du dépôt (jamais modifié ensuite). */
final readonly class DepotMovements
{
    /**
     * @param  array{package_id?: string|null, pallet_id?: string|null, from_pallet_id?: string|null, from_location_id?: string|null, to_location_id?: string|null, entry_mode?: string|null}  $facts
     */
    public function record(string $depotId, string $kind, array $facts, AuditContext $context): DepotMovement
    {
        return DepotMovement::create([
            'organization_id' => $context->organizationId, 'depot_id' => $depotId, 'kind' => $kind,
            'created_by' => $context->user?->id, 'occurred_at' => now(), ...$facts,
        ]);
    }
}
