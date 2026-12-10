<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use App\Modules\Tours\Models\TourHandlingEquipment;
use App\Modules\Tours\Models\TourTrailer;
use Illuminate\Database\Eloquent\Model;

/**
 * Verrous des ressources d'une tournée, à poser AVANT celui de la tournée, en tête de transaction.
 *
 * Ordre global, partout : personnes (ordre des identifiants, comme `TourCrewRules::lockPeople`), véhicules,
 * remorques, engins, puis la tournée. Le portail fournisseur suit le même ordre (chauffeur, véhicule, tournée).
 *
 * Toutes les lectures faites ici sont des lectures verrouillantes : sous REPEATABLE READ, InnoDB fige l'instantané
 * de la transaction à sa première lecture NON verrouillante. Celle-ci n'a donc lieu qu'après l'obtention des
 * verrous : une transaction qui attendait le verrou d'une ressource voit, une fois servie, ce que la précédente
 * a validé, et son contrôle de disponibilité en tient compte. Deux affectations simultanées de la même ressource
 * à des tournées qui se chevauchent sont ainsi sérialisées : la seconde voit la première.
 *
 * Course non testable en Pest (une seule connexion) : le raisonnement ci-dessus tient lieu de test.
 */
final readonly class TourResourceLocks
{
    /**
     * Tentatives des transactions qui posent ces verrous (`DB::transaction(..., DEADLOCK_ATTEMPTS)`) : la victime
     * d'un interblocage détecté par MySQL (1213) est rejouée par Laravel. Sûr : leurs fermetures n'écrivent qu'en
     * base (audit, liaisons) et ne mettent en file qu'après commit (`afterCommit`, verrou d'unicité relâché au
     * rollback). Sans effet dans une transaction englobante : Laravel ne rejoue que la plus externe.
     */
    public const int DEADLOCK_ATTEMPTS = 3;

    /** Colonnes qui font la fenêtre de la tournée. */
    private const array WINDOW = ['tour_date', 'planned_start_at', 'planned_end_at'];

    /**
     * Création : chauffeur puis véhicule fournis.
     *
     * @param  array<string, mixed>  $attributes  colonnes SQL
     */
    public function holders(array $attributes): void
    {
        $this->lock(Driver::class, [$attributes['driver_id'] ?? null]);
        $this->lock(Vehicle::class, [$attributes['vehicle_id'] ?? null]);
    }

    /**
     * Modification : nouveau chauffeur et nouveau véhicule ; et, si la fenêtre est fournie ou si la tournée
     * quitte l'état annulé, toutes ses ressources actuelles (chauffeur, équipage, véhicule, remorques, engins),
     * puisque toutes seront contrôlées. Les liaisons sont lues en mode partagé : lecture verrouillante qui
     * n'ouvre pas l'instantané et fige la composition jusqu'à la fin de la transaction.
     *
     * @param  array<string, mixed>  $attributes  colonnes SQL
     */
    public function forUpdate(Tour $tour, array $attributes): void
    {
        $drivers = [$attributes['driver_id'] ?? null];
        $vehicles = [$attributes['vehicle_id'] ?? null];
        $trailers = $equipment = [];

        if ($this->checksWholeTour($tour, $attributes)) {
            $drivers = [...$drivers, $tour->driver_id, ...TourCrewMember::where('tour_id', $tour->id)->sharedLock()->pluck('driver_id')->all()];
            $vehicles[] = $tour->vehicle_id;
            $trailers = TourTrailer::where('tour_id', $tour->id)->sharedLock()->pluck('trailer_id')->all();
            $equipment = TourHandlingEquipment::where('tour_id', $tour->id)->sharedLock()->pluck('handling_equipment_id')->all();
        }

        $this->lock(Driver::class, $drivers);
        $this->lock(Vehicle::class, $vehicles);
        $this->lock(Trailer::class, $trailers);
        $this->lock(HandlingEquipment::class, $equipment);
    }

    public function trailer(string $trailerId): void
    {
        $this->lock(Trailer::class, [$trailerId]);
    }

    /**
     * Décidé sur la tournée reçue, sans la relire (une lecture la verrouillerait avant ses ressources) : prudent,
     * la fenêtre compte dès qu'elle est fournie, même inchangée.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function checksWholeTour(Tour $tour, array $attributes): bool
    {
        $reopens = $tour->status === TourStatus::CANCELLED && array_key_exists('status', $attributes)
            && $attributes['status'] !== TourStatus::CANCELLED && $attributes['status'] !== TourStatus::CANCELLED->value;

        return $reopens || array_intersect_key($attributes, array_flip(self::WINDOW)) !== [];
    }

    /**
     * @param  class-string<Model>  $model
     * @param  list<mixed>  $ids
     */
    private function lock(string $model, array $ids): void
    {
        $ids = array_values(array_unique(array_filter($ids, fn (mixed $id): bool => is_string($id) && $id !== '')));

        if ($ids !== []) {
            sort($ids);
            $model::query()->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get(['id']);
        }
    }
}
