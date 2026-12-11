<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Fleet;

use App\Http\Requests\Api\V1\Fleet\Concerns\TrailerDimensionRules;
use App\Modules\Fleet\Enums\CouplingType;
use App\Modules\Providers\Models\Provider;
use App\Shared\Http\Rules\BelongsToActiveOrganization;
use App\Shared\Http\Rules\ExistsInStatusReferential;
use App\Shared\Http\Rules\IsTypeItemOf;
use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création d'une remorque.
 *
 * L'immatriculation est unique sur toute la plateforme ; le code l'est dans
 * l'organisation. L'attelage est obligatoire : c'est lui qui décide quels
 * camions peuvent la tirer.
 */
class StoreTrailerRequest extends FormRequest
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
        $organizationId = app(CurrentOrganizationContext::class)->getOrganizationId();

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
                'required', 'ulid',
                new IsTypeItemOf('trailer', 'Ce type de remorque n’appartient pas à l’organisation active.'),
            ],
            'code' => [
                'required', 'string', 'max:64',
                Rule::unique('trailers', 'code')->where('organization_id', $organizationId),
            ],
            'registrationNumber' => ['required', 'string', 'max:32', Rule::unique('trailers', 'registration_number')],
            'couplingType' => ['required', Rule::enum(CouplingType::class)],
            'payloadCapacity' => ['required', 'numeric', 'min:0'],
            'volumeCapacity' => ['required', 'numeric', 'min:0'],
            'palletCapacity' => ['required', 'integer', 'min:0'],
            'status' => ['required', 'string', 'max:32', new ExistsInStatusReferential('trailer')],
            ...$this->dimensionRules(),
        ];
    }
}
