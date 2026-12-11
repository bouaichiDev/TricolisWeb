<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Fleet;

use App\Http\Resources\Api\V1\Agencies\HomeDepot;
use App\Modules\Fleet\Models\Trailer;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Trailer */
class TrailerListResource extends JsonResource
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
            'trailerTypeId' => $this->trailer_type_id,
            'code' => $this->code,
            'registrationNumber' => $this->registration_number,
            'couplingType' => $this->coupling_type?->value,
            'payloadCapacity' => $this->payload_capacity,
            'volumeCapacity' => $this->volume_capacity,
            'palletCapacity' => $this->pallet_capacity,
            'status' => $this->status,
            'startDepotId' => $this->start_depot_id,
            'endDepotId' => $this->end_depot_id,
            'startDepot' => $this->whenLoaded('startDepot', fn () => HomeDepot::payload($this->startDepot)),
            'endDepot' => $this->whenLoaded('endDepot', fn () => HomeDepot::payload($this->endDepot)),
            'providerName' => $this->whenLoaded('provider', fn () => $this->provider?->name),
            'trailerTypeName' => $this->whenLoaded('trailerType', fn () => $this->trailerType->name),
        ];
    }
}
