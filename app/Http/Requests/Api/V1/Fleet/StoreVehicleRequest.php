<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Fleet;

use App\Modules\Fleet\Enums\CouplingType;
use App\Modules\Providers\Models\Provider;
use App\Shared\Http\Rules\BelongsToActiveOrganization;
use App\Shared\Http\Rules\ExistsInStatusReferential;
use App\Shared\Http\Rules\IsTypeItemOf;
use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création d'un véhicule.
 *
 * L'immatriculation est unique sur toute la plateforme : une plaque identifie
 * un véhicule physique.
 */
class StoreVehicleRequest extends FormRequest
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
        $organizationId = app(CurrentOrganizationContext::class)->getOrganizationId();

        return [
            // Dépôts de rattachement ; la fin nulle = retour au départ. L'appartenance
            // à l'organisation est contrôlée par l'Action (DepotScopeGuard).
            'startDepotId' => ['nullable', 'ulid'],
            'endDepotId' => ['nullable', 'ulid'],
            // Facultatif : le transporteur possede ses propres camions.
            'providerId' => [
                'nullable', 'ulid',
                new BelongsToActiveOrganization(Provider::class, null, 'Ce fournisseur n’appartient pas à l’organisation active.'),
            ],
            'vehicleTypeId' => [
                'required', 'ulid',
                new IsTypeItemOf('vehicle', 'Ce type de véhicule n’appartient pas à l’organisation active.'),
            ],
            'code' => [
                'required', 'string', 'max:64',
                Rule::unique('vehicles', 'code')->where('organization_id', $organizationId),
            ],
            'registrationNumber' => ['required', 'string', 'max:32', Rule::unique('vehicles', 'registration_number')],
            'payloadCapacity' => ['required', 'numeric', 'min:0'],
            'volumeCapacity' => ['required', 'numeric', 'min:0'],
            'palletCapacity' => ['required', 'integer', 'min:0'],
            'status' => ['required', 'string', 'max:32', new ExistsInStatusReferential('vehicle')],
            'licenseCategory' => ['nullable', 'string', Rule::in(['B', 'C1', 'C', 'CE', 'C1E', 'BE'])],
            'grossWeightKg' => ['nullable', 'integer', 'min:0', 'max:4294967295'],
            'axleWeightKg' => ['nullable', 'integer', 'min:0', 'max:4294967295'],
            'lengthM' => ['nullable', 'numeric', 'min:0', 'max:999.99'],
            'widthM' => ['nullable', 'numeric', 'min:0', 'max:99.99'],
            'heightM' => ['nullable', 'numeric', 'min:0', 'max:99.99'],
            'floorLengthM' => ['nullable', 'numeric', 'min:0', 'max:999.99'],
            'couplingType' => ['nullable', Rule::enum(CouplingType::class)],
        ];
    }

    /**
     * Les bornes suivent les colonnes SQL : au-delà, MySQL lèverait une erreur 500.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'grossWeightKg.max' => 'Le poids total ne peut pas dépasser 4 294 967 295 kg.',
            'axleWeightKg.max' => 'Le poids par essieu ne peut pas dépasser 4 294 967 295 kg.',
            'lengthM.max' => 'La longueur ne peut pas dépasser 999,99 m.',
            'widthM.max' => 'La largeur ne peut pas dépasser 99,99 m.',
            'heightM.max' => 'La hauteur ne peut pas dépasser 99,99 m.',
            'floorLengthM.max' => 'La longueur de plancher ne peut pas dépasser 999,99 m.',
        ];
    }
}
