<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;

/**
 * Anomalies de colis. Voir (historique compris, sans `audit.view`), gérer (ouvrir, noter,
 * confirmer retrouvé), régulariser : trois permissions, car régulariser engage le stock.
 * L'approbation de la demande de correction reste à `stock_adjustment_requests.review`.
 */
class PackageAnomalyPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'packages.view_anomalies');
    }

    public function view(User $user, PackageAnomaly $anomaly): bool
    {
        return $this->hasPermission($user, $anomaly->organization_id, 'packages.view_anomalies');
    }

    public function create(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'packages.manage_anomalies');
    }

    public function manage(User $user, PackageAnomaly $anomaly): bool
    {
        return $this->hasPermission($user, $anomaly->organization_id, 'packages.manage_anomalies');
    }

    public function regularize(User $user, PackageAnomaly $anomaly): bool
    {
        return $this->hasPermission($user, $anomaly->organization_id, 'packages.regularize_anomalies');
    }
}
