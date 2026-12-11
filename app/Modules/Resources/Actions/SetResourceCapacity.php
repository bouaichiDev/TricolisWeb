<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Support\DatedRows;
use App\Modules\Resources\Support\SystemUnits;
use App\Modules\Resources\Support\ValidityPeriod;
use App\Shared\Support\AuditContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Pose une capacité sur une ressource, dans une unité de l’organisation. */
final readonly class SetResourceCapacity
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{unitId: string, value: int|float|string, level?: int|null, validFrom?: string|null, validTo?: string|null}  $data */
    public function execute(ResourceType $type, Model $resource, array $data, AuditContext $context): ResourceCapacity
    {
        $unit = MeasurementUnit::inOrganization($context->organizationId)->findOrFail($data['unitId']);

        // Pour un véhicule ou une remorque, ces quatre unités vivent sur la fiche.
        if (in_array($type, [ResourceType::Vehicle, ResourceType::Trailer], true) && SystemUnits::isColumnBacked($unit->code)) {
            throw ValidationException::withMessages([
                'unitId' => ['Cette capacité se règle sur la fiche du véhicule.'],
            ]);
        }

        $period = ValidityPeriod::fromNullable($data['validFrom'] ?? null, $data['validTo'] ?? null);

        return DB::transaction(function () use ($type, $resource, $unit, $data, $period, $context): ResourceCapacity {
            // Verrou sur la ressource : deux poses simultanées ne se chevauchent pas.
            $resource->newQuery()->whereKey($resource->getKey())->lockForUpdate()->first();

            DatedRows::assertNoOverlap(
                ResourceCapacity::query()->where('resource_type', $type->value)
                    ->where('resource_id', $resource->getKey())->where('unit_id', $unit->id),
                $period,
                null,
                'validFrom',
            );

            $capacity = ResourceCapacity::create([
                'organization_id' => $context->organizationId,
                'resource_type' => $type->value,
                'resource_id' => $resource->getKey(),
                'unit_id' => $unit->id,
                'value' => $data['value'],
                'level' => $data['level'] ?? null,
                'valid_from' => $period->from?->toDateString(),
                'valid_to' => $period->to?->toDateString(),
                'created_by' => $context->user?->id,
                'created_at' => now(),
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'resource_capacity.set', $capacity, null, $capacity->toArray(), null, $context->ipAddress);

            return $capacity;
        });
    }
}
