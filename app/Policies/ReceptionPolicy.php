<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Receptions\Models\Reception;

/**
 * Réceptions : voir, constater, clôturer, traiter les colis inconnus, créations exceptionnelles. Le périmètre par dépôt est appliqué
 * en plus par `ReceptionScope` : la permission seule n'ouvre aucun dépôt.
 */
class ReceptionPolicy extends BaseOrganizationPolicy
{
    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'receptions.view');
    }

    public function check(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'receptions.check');
    }

    public function close(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'receptions.close');
    }

    /** Refuser un colis présenté (il n'entre pas au dépôt), en plus de `check`. */
    public function refuse(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'receptions.refuse');
    }

    /** Clôture exceptionnelle (colis non constatés), en plus de `close`. */
    public function closePartially(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'receptions.close_partial');
    }

    /** Traiter les colis inconnus signalés en réception. */
    public function resolveExceptions(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'receptions.resolve_exceptions');
    }

    /** Créer une réception hors import, pour un transport non annoncé (écart 4). */
    public function createExceptional(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, 'receptions.create_exceptional');
    }

    /** Créer un colis physique sans fiche dans cette réception (écart 4). */
    public function createPackageExceptionally(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'packages.create_exceptional');
    }

    /** Associer un colis existant à cette réception, hors import (écart 4). */
    public function linkPackageExceptionally(User $user, Reception $reception): bool
    {
        return $this->hasPermission($user, $reception->organization_id, 'packages.link_order_exceptional');
    }
}
