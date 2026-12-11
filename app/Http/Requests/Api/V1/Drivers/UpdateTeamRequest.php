<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers;

use App\Http\Requests\Api\V1\Drivers\Concerns\TeamMemberRules;
use App\Shared\Http\Rules\ExistsInStatusReferential;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Modification partielle d'une équipe ; `members`, s'il est fourni, remplace
 * tous les membres.
 */
class UpdateTeamRequest extends FormRequest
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
        $team = $this->route('team');

        return [
            'code' => [
                'sometimes', 'string', 'max:64',
                Rule::unique('teams', 'code')->where('organization_id', $team?->organization_id)->ignore($team?->id),
            ],
            'name' => ['sometimes', 'string', 'max:255'],
            'status' => ['sometimes', 'string', 'max:32', new ExistsInStatusReferential('team')],
            ...$this->memberRules('sometimes'),
        ];
    }
}
