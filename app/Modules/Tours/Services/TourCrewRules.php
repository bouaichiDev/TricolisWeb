<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use Illuminate\Validation\ValidationException;

/**
 * Règles communes de l'équipage : tournée ouverte, verrou des personnes et
 * photographie de l'équipage pour l'audit. La disponibilité d'une personne
 * (horaires, indisponibilités, autre tournée qui chevauche) relève de
 * `TourResourceAvailability`.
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
     * Verrouille les fiches des personnes, dans l'ordre des identifiants.
     *
     * À appeler AVANT de verrouiller la tournée : le portail fournisseur
     * (AssignProviderTourResources) verrouille la ressource puis la tournée,
     * même ordre donc pas de cycle. Sans ce verrou, deux ajouts simultanés de
     * la même personne à deux tournées qui se chevauchent passeraient tous deux
     * le contrôle de disponibilité ; le verrou les sérialise. Condition : aucune
     * lecture simple avant ce verrou dans la transaction (sous REPEATABLE READ,
     * elle figerait l'instantané) ; les lectures préalables sont verrouillantes,
     * et la seconde transaction voit alors la première.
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
