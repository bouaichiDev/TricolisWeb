<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Resources\Models\ResourceUnavailability;
use Carbon\CarbonInterface;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Une indisponibilité ; les instants sont rendus en ISO 8601 dans le fuseau de l'organisation. @mixin ResourceUnavailability */
class ResourceUnavailabilityResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        $timezone = OrganizationClock::timezone($this->organization_id);
        $iso = static fn (?CarbonInterface $at): ?string => $at?->copy()->setTimezone($timezone)->toIso8601String();

        return [
            'id' => $this->id,
            'resourceType' => $this->resource_type,
            'resourceId' => $this->resource_id,
            'startsAt' => $iso($this->starts_at),
            'endsAt' => $iso($this->ends_at),
            'reasonId' => $this->reason_id,
            'reason' => $this->whenLoaded('reason', fn () => ['code' => $this->reason->code, 'name' => $this->reason->name]),
            'comment' => $this->comment,
            'createdBy' => $this->created_by,
            'createdAt' => $iso($this->created_at),
            'cancelledBy' => $this->cancelled_by,
            'cancelledAt' => $iso($this->cancelled_at),
        ];
    }
}
