<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Drivers;

use App\Modules\Drivers\Models\Driver;
use App\Http\Resources\Api\V1\Agencies\HomeDepot;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Chauffeur vu depuis une liste.
 *
 * @mixin Driver
 */
class DriverListResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'organizationId' => $this->organization_id,
            'providerId' => $this->provider_id,
            'userId' => $this->user_id,
            'addressId' => $this->address_id,
            'contactId' => $this->contact_id,
            'code' => $this->code,
            'name' => $this->name,
            'status' => $this->status,
            'kind' => $this->kind?->value ?? 'driver',
            'startDepotId' => $this->start_depot_id,
            'endDepotId' => $this->end_depot_id,
            'startDepot' => $this->whenLoaded('startDepot', fn () => HomeDepot::payload($this->startDepot)),
            'endDepot' => $this->whenLoaded('endDepot', fn () => HomeDepot::payload($this->endDepot)),
            'providerName' => $this->whenLoaded('provider', fn () => $this->provider->name),
            'userEmail' => $this->whenLoaded('user', fn () => $this->user->email),
        ];
    }
}
