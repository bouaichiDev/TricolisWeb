<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Packages;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Le colis est retrouvé : un motif, un emplacement et un état constaté facultatifs. */
class FoundPackageAnomalyRequest extends FormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', 'max:2000'],
            'stockLocationId' => ['sometimes', 'nullable', 'ulid'],
            'condition' => ['sometimes', 'nullable', 'string', Rule::in(array_keys((array) config('mobile.returns.conditions')))],
            'version' => ['sometimes', 'integer', 'min:1'],
        ];
    }
}
