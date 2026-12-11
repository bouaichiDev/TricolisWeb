<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
});

// La colonne de la tournee signale un chargement qui depasse le vehicule :
// elle doit donc recevoir ses capacites avec la liste, sans ouvrir sa fiche.
it('lists each tour with the capacities of its vehicle', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create([
        'payload_capacity' => 500,
        'volume_capacity' => 50,
        'pallet_capacity' => 150,
    ]);
    Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $vehicle->id]);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson('/api/v1/tours')
        ->assertOk()
        ->assertJsonPath('data.0.vehicleCapacity', [
            'weight' => '500.0000',
            'volume' => '50.0000',
            'pallets' => 150,
        ]);
});

it('gives no capacity to a tour without a vehicle', function (): void {
    Tour::factory()->forOrganization($this->organization)->create();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson('/api/v1/tours')
        ->assertOk()
        ->assertJsonPath('data.0.vehicleCapacity', null);
});

it('lists a tour with the capacity of its whole combination', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 500, 'volume_capacity' => 50, 'pallet_capacity' => 18]);
    $trailer = Trailer::factory()->forOrganization($this->organization)->create(['payload_capacity' => 300, 'volume_capacity' => 20, 'pallet_capacity' => 14]);
    $tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $vehicle->id]);
    DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson('/api/v1/tours')
        ->assertOk()
        ->assertJsonPath('data.0.vehicleCapacity', ['weight' => '800.0000', 'volume' => '70.0000', 'pallets' => 32]);
});

it('lists the real capacity: the space taken by loaded equipment is subtracted, as in the detail', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 1000, 'volume_capacity' => 40, 'pallet_capacity' => 18]);
    $tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $vehicle->id]);
    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create(['weight_kg' => 400, 'occupied_volume_m3' => '1.5']);
    DB::table('tour_handling_equipment')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'handling_equipment_id' => $equipment->id]);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson('/api/v1/tours')
        ->assertOk()
        ->assertJsonPath('data.0.vehicleCapacity', ['weight' => '600.0000', 'volume' => '38.5000', 'pallets' => 18]);
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/tours/{$tour->id}")
        ->assertJsonPath('data.capacities.kg', '600.0000');
});

it('shows the attached trailers, ordered, in the detail combination', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $trailer = Trailer::factory()->forOrganization($this->organization)->create(['code' => 'REM-77', 'registration_number' => 'RE-777-ZZ']);
    $tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $vehicle->id]);
    DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/tours/{$tour->id}")
        ->assertOk()
        ->assertJsonPath('data.combination.trailers', [
            ['id' => $trailer->id, 'code' => 'REM-77', 'registrationNumber' => 'RE-777-ZZ', 'position' => 1],
        ]);
});
