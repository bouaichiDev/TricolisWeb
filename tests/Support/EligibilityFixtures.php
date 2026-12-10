<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\Service;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Resources\Models\ServiceRequirement;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Jeu d'essai du contrôle d'éligibilité : aptitudes, attributions datées,
 * exigences de prestation et tournées équipées.
 */
final class EligibilityFixtures
{
    public const string TOUR_DATE = '2026-12-15';

    public static function qualification(Organization $organization, string $code): Qualification
    {
        return Qualification::where('organization_id', $organization->id)->where('code', $code)->firstOrFail();
    }

    /** Habilitation de personne à niveaux (« Montage », niveaux 1 à 3). */
    public static function skill(Organization $organization, string $code = 'montage', string $name = 'Montage', ?int $maxLevel = 3): Qualification
    {
        return Qualification::create([
            'organization_id' => $organization->id, 'code' => $code, 'name' => $name, 'kind' => 'skill',
            'target' => 'person', 'max_level' => $maxLevel, 'status' => 'active',
        ]);
    }

    /** @param  array<string, mixed>  $attributes  level, value, valid_from, valid_to */
    public static function grant(Model $holder, Qualification $qualification, array $attributes = []): ResourceQualification
    {
        return ResourceQualification::create([
            'organization_id' => $qualification->organization_id, 'resource_type' => $holder->getMorphClass(),
            'resource_id' => $holder->getKey(), 'qualification_id' => $qualification->id, ...$attributes,
        ]);
    }

    public static function require(Service $service, Qualification $qualification, ?int $minLevel = null, int|string|null $minValue = null): ServiceRequirement
    {
        return ServiceRequirement::create([
            'organization_id' => $service->organization_id, 'service_id' => $service->id,
            'qualification_id' => $qualification->id, 'min_level' => $minLevel, 'min_value' => $minValue,
        ]);
    }

    public static function service(Organization $organization, string $name = 'Livraison'): Service
    {
        return Service::factory()->forOrganization($organization)->create(['name' => $name]);
    }

    /** @param  array<string, mixed>  $attributes */
    public static function tour(Organization $organization, array $attributes = []): Tour
    {
        return Tour::factory()->forOrganization($organization)->create(['tour_date' => self::TOUR_DATE, ...$attributes]);
    }

    /** Un service de commande de cette prestation (numéro `$serviceNumber`), planifié sur un nouvel arrêt de la tournée. */
    /** @param  array<string, mixed>  $line  attributs de la ligne planifiée (statut…) */
    public static function plan(Tour $tour, Service $service, ?string $serviceNumber = null, array $line = []): OrderService
    {
        $order = Order::factory()->forOrganization($tour->organization)->create();
        $orderService = OrderService::factory()->create(array_filter([
            'order_id' => $order->id, 'service_id' => $service->id, 'service_number' => $serviceNumber,
        ]));
        $sequence = (int) TourStop::where('tour_id', $tour->id)->max('sequence') + 1;
        $stop = TourStop::factory()->forTour($tour)->atSequence($sequence)->create();
        TourStopService::factory()->forStop($stop)->create(['order_service_id' => $orderService->id, ...$line]);

        return $orderService;
    }

    public static function vehicle(Organization $organization, ?string $licenceCategory = null): Vehicle
    {
        return Vehicle::factory()->forOrganization($organization)->withoutProvider()
            ->create(['license_category' => $licenceCategory, 'coupling_type' => 'pin']);
    }

    public static function person(Organization $organization, bool $helper = false): Driver
    {
        $factory = Driver::factory()->forOrganization($organization)->withoutProvider();

        return ($helper ? $factory->helper() : $factory)->create();
    }

    public static function trailer(Organization $organization, Tour $tour): Trailer
    {
        $trailer = Trailer::factory()->forOrganization($organization)->create(['coupling_type' => 'pin']);
        DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);

        return $trailer;
    }

    public static function crew(Tour $tour, Driver $person): void
    {
        DB::table('tour_crew_members')->insert([
            'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'driver_id' => $person->id, 'role' => $person->kind->value, 'team_id' => null,
        ]);
    }

    public static function equipment(Organization $organization, Tour $tour): HandlingEquipment
    {
        $equipment = HandlingEquipment::factory()->forOrganization($organization)->create();
        DB::table('tour_handling_equipment')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'handling_equipment_id' => $equipment->id]);

        return $equipment;
    }
}
