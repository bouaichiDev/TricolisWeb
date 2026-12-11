<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Http\Resources\Api\V1\Types\TypeItemResource;
use App\Modules\Resources\Models\HandlingEquipment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin HandlingEquipment */
class HandlingEquipmentResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'organizationId' => $this->organization_id,
            'depotId' => $this->depot_id,
            'handlingTypeId' => $this->handling_type_id,
            'code' => $this->code,
            'name' => $this->name,
            'serialNumber' => $this->serial_number,
            'weightKg' => $this->weight_kg,
            'occupiedVolumeM3' => $this->occupied_volume_m3,
            'occupiedFloorM' => $this->occupied_floor_m,
            'status' => $this->status,
            'handlingType' => new TypeItemResource($this->whenLoaded('handlingType')),
        ];
    }
}
