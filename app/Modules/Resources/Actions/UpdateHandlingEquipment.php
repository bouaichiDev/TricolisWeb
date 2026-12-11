<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Services\HandlingEquipmentScope;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Modifie un engin. Son poids change le poids des tournées qui l'embarquent :
 * leurs estimations d'itinéraire sont invalidées.
 */
final readonly class UpdateHandlingEquipment
{
    public function __construct(
        private HandlingEquipmentScope $scope,
        private WriteAuditLog $audit,
    ) {}

    /** @param  array<string, mixed>  $attributes  colonnes SQL à modifier */
    public function execute(HandlingEquipment $equipment, array $attributes, AuditContext $context): HandlingEquipment
    {
        if ($attributes === []) {
            return $equipment;
        }

        if (isset($attributes['handling_type_id'])) {
            $this->scope->type($attributes['handling_type_id'], $context->organizationId);
        }

        if (isset($attributes['depot_id'])) {
            $this->scope->depot($attributes['depot_id'], $context->organizationId);
        }

        return DB::transaction(function () use ($equipment, $attributes, $context): HandlingEquipment {
            $before = $equipment->only(array_keys($attributes));
            $equipment->update($attributes);
            RouteEstimateInvalidator::tours(
                DB::table('tour_handling_equipment')->where('handling_equipment_id', $equipment->id)->pluck('tour_id')->all(),
            );
            $after = $equipment->fresh()->only(array_keys($attributes));

            if ($before !== $after) {
                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    'handling_equipment.updated',
                    $equipment,
                    $before,
                    $after,
                    null,
                    $context->ipAddress,
                );
            }

            return $equipment->fresh();
        });
    }
}
