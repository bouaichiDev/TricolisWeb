<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Modules\Resources\Models\ResourceCost;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ResourceCost */
class ResourceCostResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'resourceType' => $this->resource_type,
            'resourceId' => $this->resource_id,
            'costType' => $this->cost_type,
            'amount' => $this->amount,
            'currencyCode' => $this->currency_code,
            'validFrom' => $this->valid_from?->toDateString(),
            'validTo' => $this->valid_to?->toDateString(),
            'createdAt' => $this->created_at?->toIso8601String(),
        ];
    }
}
