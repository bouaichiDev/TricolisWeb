<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Orders;

use App\Modules\Orders\Models\Service;
use App\Modules\Resources\Models\ServiceRequirement;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une prestation du catalogue, avec ses exigences (aptitudes que la tournée
 * doit réunir) quand elles sont chargées.
 *
 * @mixin Service
 */
class ServiceResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'organizationId' => $this->organization_id,
            'code' => $this->code,
            'name' => $this->name,
            'unit' => $this->unit,
            'defaultDurationMinutes' => $this->default_duration_minutes,
            'billableToCustomer' => $this->billable_to_customer,
            'payableToProvider' => $this->payable_to_provider,
            'requiresAddress' => $this->requires_address,
            'requiresContact' => $this->requires_contact,
            'status' => $this->status,
            'requirements' => $this->whenLoaded('requirements', fn (): array => $this->requirements
                ->sortBy(static fn (ServiceRequirement $requirement): string => (string) $requirement->qualification?->name)
                ->values()
                ->map(static fn (ServiceRequirement $requirement): array => [
                    'qualificationId' => $requirement->qualification_id,
                    'code' => $requirement->qualification?->code,
                    'name' => $requirement->qualification?->name,
                    'minLevel' => $requirement->min_level,
                    'minValue' => $requirement->min_value,
                ])->all()),
        ];
    }
}
