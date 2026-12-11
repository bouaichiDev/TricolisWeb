<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Drivers\Models\Team;
use App\Modules\Identity\Models\User;

/**
 * L'équipe porte son organisation : la permission s'évalue dessus.
 */
class TeamPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'teams.view');
    }

    public function view(User $user, Team $team): bool
    {
        return $this->hasPermission($user, $team->organization_id, 'teams.view');
    }

    public function create(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'teams.create');
    }

    public function update(User $user, Team $team): bool
    {
        return $this->hasPermission($user, $team->organization_id, 'teams.update');
    }

    public function delete(User $user, Team $team): bool
    {
        return $this->hasPermission($user, $team->organization_id, 'teams.delete');
    }
}
