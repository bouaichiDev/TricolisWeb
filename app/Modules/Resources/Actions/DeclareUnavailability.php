<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Data\UnavailabilityData;
use App\Modules\Resources\DTOs\UnavailabilityOutcome;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceUnavailability;
use App\Modules\Resources\Services\AffectedTours;
use App\Modules\Resources\Support\UnavailabilityRules as Rules;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Déclare une indisponibilité. Acceptée même si la ressource est sur une
 * tournée : les tournées touchées sont rendues, à l'appelant d'en décider.
 */
final readonly class DeclareUnavailability
{
    public function __construct(private WriteAuditLog $audit, private AffectedTours $affected) {}

    public function execute(ResourceType $type, string $resourceId, UnavailabilityData $data, AuditContext $context): UnavailabilityOutcome
    {
        Rules::assertPeriod($data->startsAt, $data->endsAt);

        return DB::transaction(function () use ($type, $resourceId, $data, $context): UnavailabilityOutcome {
            // Verrou sur la ressource : deux déclarations simultanées ne se chevauchent pas.
            $resource = $type->modelClass()::query()->whereKey($resourceId)->lockForUpdate()->firstOrFail();
            Rules::assertReason($data->reasonId, $context->organizationId);
            Rules::assertNoOverlap($type->value, $resourceId, $data->startsAt, $data->endsAt, null);

            $unavailability = ResourceUnavailability::create([
                'organization_id' => $context->organizationId,
                'resource_type' => $type->value,
                'resource_id' => $resourceId,
                'starts_at' => $data->startsAt->utc()->format(Rules::FORMAT),
                'ends_at' => $data->endsAt->utc()->format(Rules::FORMAT),
                'reason_id' => $data->reasonId,
                'comment' => $data->comment,
                'created_by' => $context->user?->id,
                'created_at' => now(),
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'resource.unavailability_declared', $resource, null, [
                'unavailabilityId' => $unavailability->id, 'startsAt' => $data->startsAt->utc()->toIso8601String(),
                'endsAt' => $data->endsAt->utc()->toIso8601String(), 'reasonId' => $data->reasonId, 'comment' => $data->comment,
            ], null, $context->ipAddress);

            return new UnavailabilityOutcome($unavailability, $this->affected->find($type, $resourceId, $context->organizationId, $data->startsAt, $data->endsAt));
        });
    }
}
