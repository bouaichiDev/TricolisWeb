<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Orders;

use Illuminate\Foundation\Http\FormRequest;

/**
 * L'ensemble complet des exigences d'une prestation ; une liste vide les
 * retire toutes. L'appartenance des aptitudes à l'organisation, le niveau et
 * la valeur sont vérifiés par l'Action, qui connaît chaque aptitude.
 */
class SyncServiceRequirementsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'requirements' => ['present', 'array', 'max:50'],
            'requirements.*' => ['array:qualificationId,minLevel,minValue'],
            'requirements.*.qualificationId' => ['required', 'ulid', 'distinct'],
            'requirements.*.minLevel' => ['nullable', 'integer', 'min:1', 'max:255'],
            'requirements.*.minValue' => ['nullable', 'numeric', 'min:0', 'max:999999999.999'],
        ];
    }
}
