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
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create([
        'payload_capacity' => 1000, 'volume_capacity' => 40, 'pallet_capacity' => 18, 'floor_length_m' => 6,
    ]);
    $this->tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $this->vehicle->id]);
    $this->equipment = fn (array $o = []): HandlingEquipment => HandlingEquipment::factory()
        ->forOrganization($this->organization)->create($o);
    $this->load = fn (Tour $tour, HandlingEquipment $e) => DB::table('tour_handling_equipment')->insert([
        'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'handling_equipment_id' => $e->id,
    ]);
    $this->show = fn (Tour $tour) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/tours/{$tour->id}");
});

it('gives the capacities of the vehicle alone when nothing is loaded', function (): void {
    ($this->show)($this->tour)->assertOk()
        ->assertJsonPath('data.capacities', ['kg' => '1000.0000', 'm3' => '40.0000', 'pallet' => '18.0000', 'floor_m' => '6.0000'])
        ->assertJsonPath('data.handlingEquipment', []);
});

it('subtracts the space taken by a pallet jack', function (): void {
    ($this->load)($this->tour, ($this->equipment)(['weight_kg' => 150, 'occupied_volume_m3' => '0.5', 'occupied_floor_m' => '1.2']));

    ($this->show)($this->tour)->assertOk()
        ->assertJsonPath('data.capacities.m3', '39.5000')
        ->assertJsonPath('data.capacities.kg', '850.0000')
        ->assertJsonPath('data.capacities.floor_m', '4.8000')
        ->assertJsonPath('data.capacities.pallet', '18.0000')
        ->assertJsonPath('data.handlingEquipment.0.weightKg', 150)
        ->assertJsonPath('data.handlingEquipment.0.occupiedVolumeM3', '0.5000');
});

it('sums the vehicle and the trailers', function (): void {
    $trailer = Trailer::factory()->forOrganization($this->organization)->create([
        'payload_capacity' => 500, 'volume_capacity' => 20, 'pallet_capacity' => 10, 'floor_length_m' => null,
    ]);
    DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $this->tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);
    ($this->load)($this->tour, ($this->equipment)(['occupied_volume_m3' => '0.5']));

    ($this->show)($this->tour)->assertOk()
        ->assertJsonPath('data.capacities.m3', '59.5000')
        ->assertJsonPath('data.capacities.pallet', '28.0000')
        ->assertJsonPath('data.capacities.floor_m', '4.8000');
});

it('never goes below zero', function (): void {
    ($this->load)($this->tour, ($this->equipment)(['weight_kg' => 5000, 'occupied_volume_m3' => '50', 'occupied_floor_m' => '9']));

    ($this->show)($this->tour)->assertOk()
        ->assertJsonPath('data.capacities.m3', '0.0000')
        ->assertJsonPath('data.capacities.kg', '0.0000')
        ->assertJsonPath('data.capacities.floor_m', '0.0000');
});

it('gives only zero for the equipment weight on a tour without vehicle', function (): void {
    $tour = Tour::factory()->forOrganization($this->organization)->create();
    ($this->load)($tour, ($this->equipment)(['weight_kg' => 100, 'occupied_volume_m3' => 0, 'occupied_floor_m' => 0]));

    ($this->show)($tour)->assertOk()
        ->assertJsonPath('data.capacities', ['kg' => '0.0000']);
});
