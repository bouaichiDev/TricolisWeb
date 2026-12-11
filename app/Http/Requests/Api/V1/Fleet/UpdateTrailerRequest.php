<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Fleet;

use App\Http\Requests\Api\V1\Fleet\Concerns\TrailerDimensionRules;
use App\Modules\Fleet\Enums\CouplingType;
use App\Modules\Providers\Models\Provider;
use App\Shared\Http\Rules\BelongsToActiveOrganization;
use App\Shared\Http\Rules\ExistsInStatusReferential;
use App\Shared\Http\Rules\IsTypeItemOf;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTrailerRequest extends FormRequest
{
    use TrailerDimensionRules;

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        $trailer = $this->route('trailer');

        return [
            // Dépôts de rattachement ; la fin nulle = retour au départ. L'appartenance
            // à l'organisation est contrôlée par l'Action (DepotScopeGuard).
            'startDepotId' => ['nullable', 'ulid'],
            'endDepotId' => ['nullable', 'ulid'],
            'providerId' => [
                'nullable', 'ulid',
                new BelongsToActiveOrganization(Provider::class, null, 'Ce fournisseur n’appartient pas à l’organisation active.'),
            ],
            'trailerTypeId' => [
                'sometimes', 'ulid',
                new IsTypeItemOf('trailer', 'Ce type de remorque n’appartient pas à l’organisation active.'),
            ],
            'code' => [
                'sometimes', 'string', 'max:64',
                Rule::unique('trailers', 'code')->where('organization_id', $trailer?->organization_id)->ignore($trailer?->id),
            ],
            'registrationNumber' => [
                'sometimes', 'string', 'max:32',
                Rule::unique('trailers', 'registration_number')->ignore($trailer?->id),
            ],
            'couplingType' => ['sometimes', Rule::enum(CouplingType::class)],
            'payloadCapacity' => ['sometimes', 'numeric', 'min:0'],
            'volumeCapacity' => ['sometimes', 'numeric', 'min:0'],
            'palletCapacity' => ['sometimes', 'integer', 'min:0'],
            'status' => ['sometimes', 'string', 'max:32', new ExistsInStatusReferential('trailer')],
            ...$this->dimensionRules(),
        ];
    }
}
