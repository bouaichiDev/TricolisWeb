<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers\Concerns;

use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Driver;
use App\Shared\Http\Rules\BelongsToActiveOrganization;
use Illuminate\Validation\Rule;

/**
 * Forme des membres d'une équipe ; les règles métier (responsable, doublons)
 * sont tenues par `SyncTeamMembers`.
 */
trait TeamMemberRules
{
    /**
     * @return array<string, array<int, mixed>>
     */
    protected function memberRules(string $presence): array
    {
        return [
            'members' => [$presence, 'array'],
            'members.*.driverId' => [
                'required', 'ulid',
                new BelongsToActiveOrganization(Driver::class, null, 'Cette personne n\'appartient pas à l\'organisation active.'),
            ],
            'members.*.role' => ['required', Rule::enum(TeamRole::class)],
        ];
    }
}
