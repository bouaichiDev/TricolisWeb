<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use Illuminate\Foundation\Http\FormRequest;

/** Modification d'une attribution : l'aptitude et la ressource ne changent pas. */
class UpdateResourceQualificationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'level' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:255'],
            'value' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999999'],
            'validFrom' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'validTo' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
        ];
    }
}
