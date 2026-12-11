<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Shared\Http\Rules\ExistsInStatusReferential;
use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création d'un engin. Le type et le dépôt sont vérifiés dans l'organisation
 * par l'Action ; le code est unique dans l'organisation.
 */
class StoreHandlingEquipmentRequest extends FormRequest
{
    /** Colonne SQL => clé d'entrée. */
    public const array MAPPING = [
        'depot_id' => 'depotId',
        'handling_type_id' => 'handlingTypeId',
        'code' => 'code',
        'name' => 'name',
        'serial_number' => 'serialNumber',
        'weight_kg' => 'weightKg',
        'occupied_volume_m3' => 'occupiedVolumeM3',
        'occupied_floor_m' => 'occupiedFloorM',
        'status' => 'status',
    ];

    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        $organizationId = app(CurrentOrganizationContext::class)->getOrganizationId();

        return [
            'depotId' => ['nullable', 'ulid'],
            'handlingTypeId' => ['required', 'ulid'],
            'code' => ['required', 'string', 'max:64', Rule::unique('handling_equipment', 'code')->where('organization_id', $organizationId)],
            'name' => ['required', 'string', 'max:150'],
            'serialNumber' => ['nullable', 'string', 'max:64'],
            'weightKg' => ['required', 'integer', 'min:0'],
            'occupiedVolumeM3' => ['sometimes', 'numeric', 'min:0', 'max:9999.9999'],
            'occupiedFloorM' => ['sometimes', 'numeric', 'min:0', 'max:999.99'],
            'status' => ['required', 'string', 'max:32', new ExistsInStatusReferential('handling_equipment')],
        ];
    }
}
