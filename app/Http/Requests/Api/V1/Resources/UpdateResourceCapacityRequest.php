<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use Illuminate\Foundation\Http\FormRequest;

/** Modification d’une capacité : l’unité et la ressource ne changent pas. */
class UpdateResourceCapacityRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'value' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999999999'],
            'level' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:255'],
            'validFrom' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'validTo' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
        ];
    }
}
