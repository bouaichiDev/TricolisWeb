<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Exceptions\HandlingEquipmentStillInUse;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Supprime un engin, sauf s'il est embarqué sur une tournée
 * (`HandlingEquipmentStillInUse`, 409).
 *
 * La fiche est verrouillée avant le contrôle : un embarquement simultané
 * (même ordre de verrous, engin puis tournée) attend la fin de la suppression.
 */
final readonly class DeleteHandlingEquipment
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(HandlingEquipment $equipment, AuditContext $context): void
    {
        DB::transaction(function () use ($equipment, $context): void {
            $locked = HandlingEquipment::whereKey($equipment->id)->lockForUpdate()->firstOrFail();

            if (DB::table('tour_handling_equipment')->where('handling_equipment_id', $locked->id)->exists()) {
                throw HandlingEquipmentStillInUse::loadedOnTour();
            }

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'handling_equipment.deleted',
                $locked,
                $locked->only(['depot_id', 'handling_type_id', 'code', 'name', 'weight_kg', 'status']),
                null,
                null,
                $context->ipAddress,
            );

            $locked->delete();
        });
    }
}
