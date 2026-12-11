<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Fleet;

use App\Modules\Fleet\Enums\CouplingType;
use App\Shared\Http\Requests\ListRequest;
use Illuminate\Validation\Rule;

class ListTrailerRequest extends ListRequest
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return array_merge(parent::rules(), [
            'providerId' => ['sometimes', 'ulid'],
            'trailerTypeId' => ['sometimes', 'ulid'],
            'couplingType' => ['sometimes', Rule::enum(CouplingType::class)],
            'payloadCapacityMin' => ['sometimes', 'numeric', 'min:0'],
            'volumeCapacityMin' => ['sometimes', 'numeric', 'min:0'],
            'palletCapacityMin' => ['sometimes', 'integer', 'min:0'],
        ]);
    }
}
