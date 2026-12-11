<?php

declare(strict_types=1);

namespace App\Modules\Pallets\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Pallets\Services\DepotMovements;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Crée une palette vide dans un dépôt, avec l'identifiant tiré sur l'appareil (création hors ligne). Rejouée
 * (même identifiant, même dépôt), elle rend la palette existante ; un identifiant déjà pris ailleurs est refusé.
 */
final readonly class CreatePallet
{
    public function __construct(private WriteAuditLog $audit, private DepotMovements $movements) {}

    public function execute(string $id, string $depotId, AuditContext $context): Pallet
    {
        return DB::transaction(function () use ($id, $depotId, $context): Pallet {
            $existing = Pallet::whereKey($id)->lockForUpdate()->first();
            if ($existing !== null) {
                return $existing->depot_id === $depotId && $existing->organization_id === $context->organizationId ? $existing
                    : throw ValidationException::withMessages(['palletId' => ['Cet identifiant de palette est déjà pris.']]);
            }

            $pallet = Pallet::create([
                'id' => $id, 'organization_id' => $context->organizationId, 'depot_id' => $depotId,
                'reference' => Pallet::referenceFor($id), 'status' => Pallet::ACTIVE, 'created_by' => $context->user?->id,
            ]);
            $this->movements->record($depotId, DepotMovement::PALLET_CREATED, ['pallet_id' => $pallet->id], $context);
            $this->audit->execute($context->organizationId, $context->user, 'pallet.created', $pallet, null, ['reference' => $pallet->reference], null, $context->ipAddress);

            return $pallet;
        });
    }
}
