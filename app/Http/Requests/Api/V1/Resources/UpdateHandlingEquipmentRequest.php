<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Shared\Http\Rules\ExistsInStatusReferential;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Modification partielle d'un engin. */
class UpdateHandlingEquipmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        $equipment = $this->route('handling_equipment');

        return [
            'depotId' => ['nullable', 'ulid'],
            'handlingTypeId' => ['sometimes', 'ulid'],
            'code' => [
                'sometimes', 'string', 'max:64',
                Rule::unique('handling_equipment', 'code')->where('organization_id', $equipment?->organization_id)->ignore($equipment?->id),
            ],
            'name' => ['sometimes', 'string', 'max:150'],
            'serialNumber' => ['nullable', 'string', 'max:64'],
            'weightKg' => ['sometimes', 'integer', 'min:0'],
            'occupiedVolumeM3' => ['sometimes', 'numeric', 'min:0', 'max:9999.9999'],
            'occupiedFloorM' => ['sometimes', 'numeric', 'min:0', 'max:999.99'],
            'status' => ['sometimes', 'string', 'max:32', new ExistsInStatusReferential('handling_equipment')],
        ];
    }
}
