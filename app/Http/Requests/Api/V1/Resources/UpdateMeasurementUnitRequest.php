<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use Illuminate\Foundation\Http\FormRequest;

/** Modification d’une unité : le code et la grandeur sont figés, des capacités s’y réfèrent. */
class UpdateMeasurementUnitRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'symbol' => ['sometimes', 'string', 'max:16'],
            'status' => ['sometimes', 'in:active,inactive'],
        ];
    }
}
