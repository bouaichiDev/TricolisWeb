<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use Illuminate\Database\Eloquent\Model;

/**
 * Verrous des ressources qu'une tournée va recevoir, à poser AVANT celui de la tournée.
 *
 * Ordre global, partout : personnes (ordre des identifiants, `TourCrewRules::lockPeople`), véhicules, remorques,
 * engins, puis la tournée. Le portail fournisseur suit le même ordre (chauffeur, véhicule, tournée) : pas de
 * cycle. Sans ce verrou, deux affectations simultanées de la même ressource à deux tournées qui se chevauchent
 * passeraient toutes deux le contrôle de disponibilité ; le verrou les sérialise et la seconde voit la première.
 *
 * Course non testable en Pest (une seule connexion) : le raisonnement ci-dessus tient lieu de test.
 */
final readonly class TourResourceLocks
{
    /**
     * Chauffeur puis véhicule fournis (création ou modification).
     *
     * @param  array<string, mixed>  $attributes  colonnes SQL
     */
    public function holders(array $attributes): void
    {
        $this->lock(Driver::class, $attributes['driver_id'] ?? null);
        $this->lock(Vehicle::class, $attributes['vehicle_id'] ?? null);
    }

    public function trailer(string $trailerId): void
    {
        $this->lock(Trailer::class, $trailerId);
    }

    /** @param  class-string<Model>  $model */
    private function lock(string $model, mixed $id): void
    {
        if (is_string($id) && $id !== '') {
            $model::query()->whereKey($id)->lockForUpdate()->first(['id']);
        }
    }
}
