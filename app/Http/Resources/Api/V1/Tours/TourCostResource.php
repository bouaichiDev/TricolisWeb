<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Tours;

use App\Modules\Tours\DTOs\TourCost;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin TourCost */
class TourCostResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'total' => $this->total,
            'currency' => $this->currency,
            'revenue' => $this->revenue,
            'margin' => $this->margin,
            'lines' => $this->lines,
            'warnings' => $this->warnings,
        ];
    }
}
