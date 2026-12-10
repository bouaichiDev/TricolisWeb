<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Modules\Resources\DTOs\ResourceSnapshot;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Str;

/** @mixin ResourceSnapshot */
class ResourceSnapshotResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        $characteristics = [];
        foreach ($this->characteristics as $column => $value) {
            $characteristics[Str::camel($column)] = $value;
        }

        return [
            'at' => $this->at,
            'versioned' => $this->versioned,
            'characteristics' => $characteristics,
            'qualifications' => $this->qualifications,
            'capacities' => (object) $this->capacities,
            'workSlots' => $this->workSlots,
            'costs' => $this->costs,
        ];
    }
}
