<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers;

use App\Http\Requests\Api\V1\Drivers\Concerns\TeamMemberRules;
use App\Shared\Http\Rules\ExistsInStatusReferential;
use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création d'une équipe ; le code est unique dans l'organisation.
 */
class StoreTeamRequest extends FormRequest
{
    use TeamMemberRules;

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
            'code' => [
                'required', 'string', 'max:64',
                Rule::unique('teams', 'code')->where('organization_id', $organizationId),
            ],
            'name' => ['required', 'string', 'max:255'],
            'status' => ['required', 'string', 'max:32', new ExistsInStatusReferential('team')],
            ...$this->memberRules('sometimes'),
        ];
    }
}
