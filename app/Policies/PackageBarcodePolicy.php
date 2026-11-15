<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;

/** Codes-barres alternatifs : lecture avec les colis (`packages.view`), gestion à part (`package_barcodes.manage`). */
class PackageBarcodePolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'packages.view');
    }

    public function manage(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'package_barcodes.manage');
    }
}
