<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Services\HandlingEquipmentScope;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Crée un engin de manutention dans l'organisation active. */
final readonly class CreateHandlingEquipment
{
    public function __construct(
        private HandlingEquipmentScope $scope,
        private WriteAuditLog $audit,
    ) {}

    /** @param  array<string, mixed>  $attributes  colonnes SQL, sans `organization_id` */
    public function execute(array $attributes, AuditContext $context): HandlingEquipment
    {
        $this->scope->type($attributes['handling_type_id'], $context->organizationId);

        if (($attributes['depot_id'] ?? null) !== null) {
            $this->scope->depot($attributes['depot_id'], $context->organizationId);
        }

        return DB::transaction(function () use ($attributes, $context): HandlingEquipment {
            $equipment = HandlingEquipment::create([...$attributes, 'organization_id' => $context->organizationId]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'handling_equipment.created',
                $equipment,
                null,
                $equipment->only(['depot_id', 'handling_type_id', 'code', 'name', 'weight_kg', 'status']),
                null,
                $context->ipAddress,
            );

            return $equipment;
        });
    }
}
