<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Modules\Resources\Models\MeasurementUnit;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin MeasurementUnit */
class MeasurementUnitResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'organizationId' => $this->organization_id,
            'code' => $this->code,
            'name' => $this->name,
            'symbol' => $this->symbol,
            'dimension' => $this->dimension->value,
            'isSystem' => $this->is_system,
            'status' => $this->status,
        ];
    }
}
