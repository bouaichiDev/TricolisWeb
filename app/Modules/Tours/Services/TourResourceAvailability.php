<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Exceptions\ResourceUnavailable;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Services\Availability;
use App\Modules\Resources\Services\TourWindow;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use App\Modules\Tours\Models\TourHandlingEquipment;
use App\Modules\Tours\Models\TourTrailer;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

/**
 * Refuse d'affecter à une tournée une ressource indisponible sur sa fenêtre : hors de ses horaires, en
 * indisponibilité (congé, panne…) ou prise par une autre tournée non annulée (terminées comprises) qui chevauche.
 * La tournée elle-même est ignorée, et une tournée annulée ne retient rien.
 *
 * À appeler dans la transaction de l'Action, ressource puis tournée verrouillées, avant toute écriture : la tournée
 * passée est celle d'après la modification (non enregistrée). Refus : `ResourceUnavailable`, 422 sur le champ.
 */
final readonly class TourResourceAvailability
{
    /** Colonnes qui font la fenêtre de la tournée, et le champ de requête qui porte le refus quand elles changent. */
    private const array WINDOW = ['tour_date' => 'tourDate', 'planned_start_at' => 'plannedStartAt', 'planned_end_at' => 'plannedEndAt'];

    /** Porteurs directs : colonne, type, champ de requête (chauffeur d'abord, comme l'ordre des verrous). */
    private const array HOLDERS = [['driver_id', ResourceType::Driver, 'driverId'], ['vehicle_id', ResourceType::Vehicle, 'vehicleId']];

    public function __construct(private Availability $availability) {}

    public function assert(Tour $tour, ResourceType $type, Model $resource, string $field): void
    {
        $this->check($tour, $type, $resource, $field, OrganizationClock::timezone($tour->organization_id));
    }

    /**
     * Toutes les ressources de la tournée (chauffeur, équipage, véhicule, remorques, engins), quand sa date ou ses
     * heures changent. Le refus va au champ modifié ; `tourDate` si la date change ou si plusieurs changent.
     */
    public function assertAll(Tour $tour): void
    {
        $this->checkAll($tour, OrganizationClock::timezone($tour->organization_id));
    }

    /**
     * Modification : nouveau chauffeur (`driverId`), nouveau véhicule (`vehicleId`), puis toute la tournée si sa
     * fenêtre bouge ou si elle quitte l'état annulé (réouverture : rien ne change de fenêtre, refus sur `tourDate`).
     *
     * @param  array<string, mixed>  $attributes  colonnes modifiées
     */
    public function assertChanges(Tour $current, array $attributes): void
    {
        $next = (clone $current)->forceFill($attributes);
        $timezone = OrganizationClock::timezone($next->organization_id);
        $this->checkHolders($next, $timezone);

        $reopens = $current->status === TourStatus::CANCELLED && $next->status !== TourStatus::CANCELLED;

        if ($reopens || $next->isDirty(array_keys(self::WINDOW))) {
            $this->checkAll($next, $timezone);
        }
    }

    /** Création : chauffeur et véhicule de la tournée neuve (pas encore d'équipage ni d'attelage). */
    public function assertNew(Tour $tour): void
    {
        $this->checkHolders($tour, OrganizationClock::timezone($tour->organization_id));
    }

    private function checkHolders(Tour $tour, string $timezone): void
    {
        foreach (self::HOLDERS as [$column, $type, $field]) {
            $id = $tour->getAttribute($column);

            if ($id !== null && $tour->isDirty($column)) {
                $this->check($tour, $type, $type->modelClass()::query()->findOrFail($id), $field, $timezone);
            }
        }
    }

    private function check(Tour $tour, ResourceType $type, Model $resource, string $field, string $timezone): void
    {
        if ($tour->status === TourStatus::CANCELLED) {
            return;
        }

        [$from, $to] = TourWindow::of($tour, $timezone);
        $result = $this->availability->check($type, $resource, $from, $to, $tour->getKey(), $timezone);

        ResourceUnavailable::unless($result, $field, $type, $resource);
    }

    private function checkAll(Tour $tour, string $timezone): void
    {
        if ($tour->status === TourStatus::CANCELLED) {
            return;
        }

        $changed = array_values(array_filter(self::WINDOW, fn (string $column): bool => $tour->isDirty($column), ARRAY_FILTER_USE_KEY));
        // Aucun champ de fenêtre modifié (réouverture) ou plusieurs : `tourDate`.
        $field = count($changed) === 1 ? $changed[0] : 'tourDate';
        [$from, $to] = TourWindow::of($tour, $timezone);

        foreach ($this->resourcesOf($tour) as [$type, $resources]) {
            $results = $this->availability->checkMany($type, $resources, $from, $to, $tour->getKey(), $timezone);

            foreach ($resources as $resource) {
                ResourceUnavailable::unless($results[(string) $resource->getKey()], $field, $type, $resource);
            }
        }
    }

    /** @return list<array{0: ResourceType, 1: Collection<int, Model>}> */
    private function resourcesOf(Tour $tour): array
    {
        $id = $tour->getKey();
        $people = array_filter([$tour->driver_id, ...TourCrewMember::where('tour_id', $id)->pluck('driver_id')->all()]);

        return [
            // Le chauffeur principal en tête : son refus est le premier lu.
            [ResourceType::Driver, Driver::whereIn('id', $people)->get()->sortBy(fn (Driver $d): int => $d->id === $tour->driver_id ? 0 : 1)->values()],
            [ResourceType::Vehicle, Vehicle::whereIn('id', array_filter([$tour->vehicle_id]))->get()],
            [ResourceType::Trailer, Trailer::whereIn('id', TourTrailer::where('tour_id', $id)->select('trailer_id'))->orderBy('id')->get()],
            [ResourceType::HandlingEquipment, HandlingEquipment::whereIn('id', TourHandlingEquipment::where('tour_id', $id)->select('handling_equipment_id'))->orderBy('id')->get()],
        ];
    }
}
