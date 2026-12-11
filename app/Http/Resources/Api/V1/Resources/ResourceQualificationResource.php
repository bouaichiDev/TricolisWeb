<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Resources;

use App\Modules\Resources\Models\ResourceQualification;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Une attribution à plat : l'aptitude (code, nom, nature) et son unité y sont recopiées. @mixin ResourceQualification */
class ResourceQualificationResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        $qualification = $this->qualification;

        return [
            'id' => $this->id,
            'resourceType' => $this->resource_type,
            'resourceId' => $this->resource_id,
            'qualificationId' => $this->qualification_id,
            'code' => $qualification->code,
            'name' => $qualification->name,
            'kind' => $qualification->kind->value,
            'level' => $this->level,
            'value' => $this->value,
            'unit' => $qualification->valueUnit?->symbol,
            'validFrom' => $this->valid_from?->toDateString(),
            'validTo' => $this->valid_to?->toDateString(),
            'createdAt' => $this->created_at?->toIso8601String(),
        ];
    }
}
