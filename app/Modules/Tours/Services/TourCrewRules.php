<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use Illuminate\Validation\ValidationException;

/**
 * Règles communes de l'équipage : tournée ouverte, personne libre ce jour-là,
 * et photographie de l'équipage pour l'audit.
 */
final readonly class TourCrewRules
{
    public function assertOpen(Tour $tour, string $field): void
    {
        if (in_array($tour->status, [TourStatus::COMPLETED, TourStatus::CANCELLED], true)) {
            $this->fail($field, 'Cette tournée est clôturée : son équipage ne change plus.');
        }
    }

    /**
     * Chauffeur ou équipière d'une autre tournée non annulée du même jour ?
     */
    public function assertFreeThatDay(Tour $tour, Driver $person, string $field): void
    {
        $other = Tour::where('organization_id', $tour->organization_id)
            ->whereDate('tour_date', $tour->tour_date)
            ->where('status', '!=', TourStatus::CANCELLED)
            ->whereKeyNot($tour->id)
            ->where(fn ($query) => $query->where('driver_id', $person->id)
                ->orWhereHas('crewMembers', fn ($crew) => $crew->where('driver_id', $person->id)))
            ->first();

        if ($other !== null) {
            $this->fail($field, "{$person->name} est déjà sur la tournée {$other->tour_number} ce jour-là.");
        }
    }

    /**
     * Verrouille les fiches des personnes, dans l'ordre des identifiants.
     *
     * À appeler AVANT de verrouiller la tournée : le portail fournisseur
     * (AssignProviderTourResources) verrouille la ressource puis la tournée,
     * même ordre donc pas de cycle. Sans ce verrou, deux ajouts simultanés de
     * la même personne à deux tournées du jour passeraient tous deux la règle
     * « une seule tournée par jour » ; le verrou les sérialise.
     *
     * Course non testable en Pest (une seule connexion) : le raisonnement ci-dessus tient lieu de test.
     *
     * @param  list<string>  $driverIds
     */
    public function lockPeople(array $driverIds): void
    {
        sort($driverIds);
        Driver::whereIn('id', $driverIds)->orderBy('id')->lockForUpdate()->get(['id']);
    }

    public function isOnCrew(Tour $tour, string $driverId): bool
    {
        return TourCrewMember::where('tour_id', $tour->id)->where('driver_id', $driverId)->exists();
    }

    /**
     * @return list<array{driverId: string, role: string, teamId: string|null}>
     */
    public function snapshot(Tour $tour): array
    {
        return TourCrewMember::where('tour_id', $tour->id)->orderBy('id')->get()
            ->map(fn (TourCrewMember $m): array => ['driverId' => $m->driver_id, 'role' => $m->role, 'teamId' => $m->team_id])
            ->all();
    }

    public function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => [$message]]);
    }
}
