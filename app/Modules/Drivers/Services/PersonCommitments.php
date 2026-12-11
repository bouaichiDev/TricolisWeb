<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Services;

use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Driver;
use Illuminate\Support\Facades\DB;

/**
 * Où une personne est engagée : équipes, équipages de tournée, tournées qu'elle conduit.
 *
 * À lire sous le verrou de la personne : l'ajout à un équipage et l'affectation comme chauffeur principal
 * verrouillent la personne d'abord (`TourCrewRules::lockPeople`, `TourResourceLocks`), donc ces lectures voient
 * ce que la transaction concurrente a validé. Toutes filtrées sur l'organisation de la personne.
 */
final readonly class PersonCommitments
{
    /** Statuts où une tournée ne demande plus rien à son chauffeur. */
    private const array CLOSED_TOUR_STATUSES = ['completed', 'cancelled'];

    /** Code de la première équipe de la personne (d'un rôle donné, ou de tout rôle). */
    public function team(Driver $driver, ?TeamRole $role = null): ?string
    {
        return DB::table('team_members')->join('teams', 'teams.id', '=', 'team_members.team_id')
            ->where('teams.organization_id', $driver->organization_id)
            ->where('team_members.driver_id', $driver->id)
            ->when($role !== null, fn ($query) => $query->where('team_members.role', $role?->value))
            ->orderBy('teams.code')->value('teams.code');
    }

    /** Numéro de la première tournée, quel que soit son statut, dont la personne est dans l'équipage. */
    public function crewTour(Driver $driver): ?string
    {
        return DB::table('tour_crew_members')->join('tours', 'tours.id', '=', 'tour_crew_members.tour_id')
            ->where('tours.organization_id', $driver->organization_id)
            ->where('tour_crew_members.driver_id', $driver->id)
            ->orderBy('tours.tour_number')->value('tours.tour_number');
    }

    /** Numéro de la première tournée ni terminée ni annulée dont la personne est le chauffeur principal. */
    public function openTourDriven(Driver $driver): ?string
    {
        return DB::table('tours')
            ->where('organization_id', $driver->organization_id)
            ->where('driver_id', $driver->id)
            ->whereNotIn('status', self::CLOSED_TOUR_STATUSES)
            ->orderBy('tour_date')->orderBy('tour_number')->value('tour_number');
    }
}
