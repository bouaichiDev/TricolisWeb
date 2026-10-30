<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Services;

use App\Modules\Identity\Models\User;
use App\Modules\Receptions\Models\Reception;
use Illuminate\Database\Eloquent\Builder;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Les réceptions qu'un utilisateur peut voir : celles de son organisation,
 * dans les dépôts qu'il sert (`DepotAccess`). Hors périmètre : 404, comme si
 * la réception n'existait pas.
 */
final readonly class ReceptionScope
{
    public function __construct(private DepotAccess $depots) {}

    /**
     * @return Builder<Reception>
     */
    public function receptions(User $user, string $organizationId): Builder
    {
        return Reception::query()
            ->where('organization_id', $organizationId)
            ->whereIn('depot_id', $this->depots->depotIdsFor($user, $organizationId));
    }

    public function reception(string $id, User $user, string $organizationId, bool $lock = false): Reception
    {
        $query = $this->receptions($user, $organizationId)->whereKey($id);

        return ($lock ? $query->lockForUpdate() : $query)->first()
            ?? throw new NotFoundHttpException('Réception introuvable.');
    }
}
