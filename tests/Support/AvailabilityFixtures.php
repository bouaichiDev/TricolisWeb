<?php

namespace Tests\Support;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Models\ResourceUnavailability;
use App\Modules\Resources\Models\ResourceWorkSchedule;
use Illuminate\Database\Eloquent\Model;

/** Aides des tests de disponibilité : plages horaires et indisponibilités. */
final class AvailabilityFixtures
{
    /** @param  array<string, mixed>  $extra  valid_from, valid_to */
    public static function slot(Organization $organization, Model $resource, int $weekday, string $from, string $to, array $extra = []): ResourceWorkSchedule
    {
        return ResourceWorkSchedule::create([
            'organization_id' => $organization->id, 'resource_type' => $resource->getMorphClass(), 'resource_id' => $resource->getKey(),
            'weekday' => $weekday, 'starts_at' => $from, 'ends_at' => $to, ...$extra,
        ]);
    }

    /** @param  array<string, mixed>  $extra */
    public static function unavailable(Organization $organization, Model $resource, string $startsUtc, string $endsUtc, string $reason = 'breakdown', array $extra = []): ResourceUnavailability
    {
        return ResourceUnavailability::create([
            'organization_id' => $organization->id, 'resource_type' => $resource->getMorphClass(), 'resource_id' => $resource->getKey(),
            'starts_at' => $startsUtc, 'ends_at' => $endsUtc, 'reason_id' => UnavailabilityFixtures::reason($organization, $reason)->id,
            'created_at' => now(), ...$extra,
        ]);
    }
}
