<?php

declare(strict_types=1);

namespace App\Modules\Agencies\Services;

use App\Modules\Agencies\Models\Depot;
use Illuminate\Validation\ValidationException;

/**
 * Vérifie qu'un dépôt appartient à une agence de l'organisation active.
 *
 * Partagé par les commandes (`OrderScopeGuard`) et par les ressources
 * (dépôts de rattachement) : un seul contrôle, un seul message.
 */
final readonly class DepotScopeGuard
{
    public function depot(string $depotId, string $organizationId, string $field = 'depotId'): Depot
    {
        $depot = Depot::whereKey($depotId)
            ->whereHas('agency', fn ($query) => $query->where('organization_id', $organizationId))
            ->first();

        if ($depot === null) {
            throw ValidationException::withMessages([$field => ['Ce dépôt n’appartient pas à l’organisation active.']]);
        }

        return $depot;
    }

    /**
     * Contrôle les dépôts de départ et de retour (tous deux facultatifs).
     */
    public function homeDepots(?string $startDepotId, ?string $endDepotId, string $organizationId): void
    {
        if ($startDepotId !== null) {
            $this->depot($startDepotId, $organizationId, 'startDepotId');
        }

        if ($endDepotId !== null) {
            $this->depot($endDepotId, $organizationId, 'endDepotId');
        }
    }
}
