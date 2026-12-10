<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Fleet;

use App\Modules\Fleet\Enums\CouplingType;
use App\Modules\Providers\Models\Provider;
use App\Shared\Http\Rules\BelongsToActiveOrganization;
use App\Shared\Http\Rules\ExistsInStatusReferential;
use App\Shared\Http\Rules\IsTypeItemOf;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateVehicleRequest extends FormRequest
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
        $vehicle = $this->route('vehicle');
        $providerId = $this->input('providerId', $vehicle?->provider_id);

        return [
            // Facultatif : le transporteur possede ses propres camions.
            'providerId' => [
                'nullable', 'ulid',
                new BelongsToActiveOrganization(Provider::class, null, 'Ce fournisseur n’appartient pas à l’organisation active.'),
            ],
            'vehicleTypeId' => [
                'sometimes', 'ulid',
                new IsTypeItemOf('vehicle', 'Ce type de véhicule n’appartient pas à l’organisation active.'),
            ],
            'code' => [
                'sometimes', 'string', 'max:64',
                Rule::unique('vehicles', 'code')->where('organization_id', $vehicle?->organization_id)->ignore($vehicle?->id),
            ],
            'registrationNumber' => [
                'sometimes', 'string', 'max:32',
                Rule::unique('vehicles', 'registration_number')->ignore($vehicle?->id),
            ],
            'payloadCapacity' => ['sometimes', 'numeric', 'min:0'],
            'volumeCapacity' => ['sometimes', 'numeric', 'min:0'],
            'palletCapacity' => ['sometimes', 'integer', 'min:0'],
            'status' => ['sometimes', 'string', 'max:32', new ExistsInStatusReferential('vehicle')],
            'licenseCategory' => ['nullable', 'string', Rule::in(['B', 'C1', 'C', 'CE', 'C1E', 'BE'])],
            'grossWeightKg' => ['nullable', 'integer', 'min:0'],
            'axleWeightKg' => ['nullable', 'integer', 'min:0'],
            'lengthM' => ['nullable', 'numeric', 'min:0'],
            'widthM' => ['nullable', 'numeric', 'min:0'],
            'heightM' => ['nullable', 'numeric', 'min:0'],
            'floorLengthM' => ['nullable', 'numeric', 'min:0'],
            'couplingType' => ['nullable', Rule::enum(CouplingType::class)],
        ];
    }
}
