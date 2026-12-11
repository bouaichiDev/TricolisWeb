<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceUnavailability;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Annule une indisponibilité : la ligne est conservée, marquée `cancelled_by` / `cancelled_at`. */
final readonly class CancelUnavailability
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(ResourceUnavailability $unavailability, AuditContext $context): ResourceUnavailability
    {
        return DB::transaction(function () use ($unavailability, $context): ResourceUnavailability {
            $resource = ResourceType::from($unavailability->resource_type)->modelClass()::query()
                ->whereKey($unavailability->resource_id)->lockForUpdate()->firstOrFail();
            $unavailability->refresh();

            if ($unavailability->isCancelled()) {
                throw ValidationException::withMessages(['unavailability' => ['Cette indisponibilité est déjà annulée.']]);
            }

            $unavailability->forceFill(['cancelled_by' => $context->user?->id, 'cancelled_at' => now()])->save();

            $this->audit->execute($context->organizationId, $context->user, 'resource.unavailability_cancelled', $resource, null, [
                'unavailabilityId' => $unavailability->id, 'startsAt' => $unavailability->starts_at->toIso8601String(),
                'endsAt' => $unavailability->ends_at->toIso8601String(),
            ], null, $context->ipAddress);

            return $unavailability;
        });
    }
}
