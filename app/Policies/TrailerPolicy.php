<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Identity\Models\User;

/**
 * La remorque porte son organisation : la permission s'évalue dessus.
 */
class TrailerPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'trailers.view');
    }

    public function view(User $user, Trailer $trailer): bool
    {
        return $this->hasPermission($user, $trailer->organization_id, 'trailers.view');
    }

    public function create(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'trailers.create');
    }

    public function update(User $user, Trailer $trailer): bool
    {
        return $this->hasPermission($user, $trailer->organization_id, 'trailers.update');
    }

    public function delete(User $user, Trailer $trailer): bool
    {
        return $this->hasPermission($user, $trailer->organization_id, 'trailers.delete');
    }
}
