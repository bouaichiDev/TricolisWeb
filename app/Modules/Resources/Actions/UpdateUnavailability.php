<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\DTOs\UnavailabilityOutcome;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceUnavailability;
use App\Modules\Resources\Services\AffectedTours;
use App\Modules\Resources\Support\UnavailabilityRules as Rules;
use App\Shared\Support\AuditContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Modifie début, fin, motif ou commentaire d'une indisponibilité non annulée. */
final readonly class UpdateUnavailability
{
    public function __construct(private WriteAuditLog $audit, private AffectedTours $affected) {}

    /** @param  array<string, mixed>  $changes  clés validées : startsAt, endsAt, reasonId, comment */
    public function execute(ResourceUnavailability $unavailability, array $changes, AuditContext $context): UnavailabilityOutcome
    {
        return DB::transaction(function () use ($unavailability, $changes, $context): UnavailabilityOutcome {
            $type = ResourceType::from($unavailability->resource_type);
            $resource = $type->modelClass()::query()->whereKey($unavailability->resource_id)->lockForUpdate()->firstOrFail();
            $unavailability->refresh();

            if ($unavailability->isCancelled()) {
                throw ValidationException::withMessages(['unavailability' => ['Une indisponibilité annulée ne se modifie pas.']]);
            }
            $old = $this->describe($unavailability);
            $startsAt = isset($changes['startsAt']) ? CarbonImmutable::parse($changes['startsAt']) : CarbonImmutable::parse($unavailability->starts_at, 'UTC');
            $endsAt = isset($changes['endsAt']) ? CarbonImmutable::parse($changes['endsAt']) : CarbonImmutable::parse($unavailability->ends_at, 'UTC');

            Rules::assertPeriod($startsAt, $endsAt);
            if (isset($changes['reasonId'])) {
                Rules::assertReason($changes['reasonId'], $context->organizationId);
            }
            Rules::assertNoOverlap($type->value, $unavailability->resource_id, $startsAt, $endsAt, $unavailability->id);

            $unavailability->forceFill([
                'starts_at' => $startsAt->utc()->format(Rules::FORMAT),
                'ends_at' => $endsAt->utc()->format(Rules::FORMAT),
                'reason_id' => $changes['reasonId'] ?? $unavailability->reason_id,
                'comment' => array_key_exists('comment', $changes) ? $changes['comment'] : $unavailability->comment,
            ])->save();

            $this->audit->execute($context->organizationId, $context->user, 'resource.unavailability_updated', $resource, $old, $this->describe($unavailability->refresh()), null, $context->ipAddress);

            return new UnavailabilityOutcome($unavailability, $this->affected->find($type, $unavailability->resource_id, $context->organizationId, $startsAt, $endsAt));
        });
    }

    /** @return array<string, mixed> */
    private function describe(ResourceUnavailability $u): array
    {
        return [
            'unavailabilityId' => $u->id, 'startsAt' => $u->starts_at->toIso8601String(), 'endsAt' => $u->ends_at->toIso8601String(),
            'reasonId' => $u->reason_id, 'comment' => $u->comment,
        ];
    }
}
