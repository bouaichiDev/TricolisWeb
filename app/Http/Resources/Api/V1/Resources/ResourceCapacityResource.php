<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Modules\Resources\Models\ResourceCapacity;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ResourceCapacity */
class ResourceCapacityResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'resourceType' => $this->resource_type,
            'resourceId' => $this->resource_id,
            'unitId' => $this->unit_id,
            'unit' => new MeasurementUnitResource($this->whenLoaded('unit')),
            'value' => $this->value,
            'level' => $this->level,
            'validFrom' => $this->valid_from?->toDateString(),
            'validTo' => $this->valid_to?->toDateString(),
            'createdAt' => $this->created_at?->toIso8601String(),
        ];
    }
}
