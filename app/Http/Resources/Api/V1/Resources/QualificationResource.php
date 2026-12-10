<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Modules\Resources\Models\Qualification;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Qualification */
class QualificationResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'organizationId' => $this->organization_id,
            'code' => $this->code,
            'name' => $this->name,
            'kind' => $this->kind->value,
            'target' => $this->target->value,
            'maxLevel' => $this->max_level,
            'valueUnitId' => $this->value_unit_id,
            'valueUnit' => new MeasurementUnitResource($this->whenLoaded('valueUnit')),
            'isSystem' => $this->is_system,
            'status' => $this->status,
        ];
    }
}
