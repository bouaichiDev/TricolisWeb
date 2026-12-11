<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Planning;

use Illuminate\Foundation\Http\FormRequest;

/** Calculer une proposition d'ordre ; `lockedStopIds` : arrêts qui gardent leur position. */
class ProposeOptimizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, string>> */
    public function rules(): array
    {
        return [
            'lockedStopIds' => ['sometimes', 'array'],
            'lockedStopIds.*' => ['required', 'ulid', 'distinct'],
        ];
    }
}
