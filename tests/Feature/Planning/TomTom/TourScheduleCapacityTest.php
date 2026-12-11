<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Planning\Schedule\TourSchedule;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use App\Modules\Resources\Models\HandlingEquipment;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\TomTomTours;

/**
 * L'alerte de surcharge de l'horaire juge la capacité réelle (TourCapacity, Ruling 17) : engins retranchés,
 * comparaison en bcmath. Les paramètres physiques du calcul d'itinéraire restent bruts.
 */
beforeEach(function (): void {
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    TomTomTours::enable();
    $this->organization = authOrganization();
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 1000, 'volume_capacity' => 10]);
    $this->tour = TomTomTours::tour($this->organization, [['minutes' => 10]], ['vehicle_id' => $this->vehicle->id, 'total_weight' => 950]);
    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create(['weight_kg' => 400, 'occupied_volume_m3' => 0]);
    DB::table('tour_handling_equipment')->insert(['id' => (string) Str::ulid(), 'tour_id' => $this->tour->id, 'handling_equipment_id' => $equipment->id]);
});

it('signale une surcharge au-delà de la capacité nette des engins embarqués', function (): void {
    TomTomTours::fakeRoute([[9000, 900], [9000, 900]]);

    $alert = collect(app(TourSchedule::class)->compute($this->tour)->schedule['alerts'])->firstWhere('code', 'capacity_exceeded');

    expect($alert)->toMatchArray(['dimension' => 'weightKg', 'load' => 950.0, 'capacity' => '600.0000']);
});

it('donne la capacité réelle en chaînes, sans toucher aux paramètres d’itinéraire', function (): void {
    $input = app(TourScheduleInputs::class)->for($this->tour);

    expect($input->capacity)->toBe(['weightKg' => '600.0000', 'volumeM3' => '10.0000']);
});
