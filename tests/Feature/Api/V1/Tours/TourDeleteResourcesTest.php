<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/*
 * Les liaisons de ressources d'une tournée (équipage, remorques, engins) sont en `restrictOnDelete` sur `tour_id` :
 * DeleteTourAction les retire avant la tournée, même sur une tournée annulée où on ne peut plus les retirer à la main.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->delete = fn (Tour $tour) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/tours/{$tour->id}");
    $this->crew = function (Tour $tour): void {
        $helper = Driver::factory()->forOrganization($this->organization)->withoutProvider()->helper()->create();
        DB::table('tour_crew_members')->insert([
            'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'driver_id' => $helper->id, 'role' => 'helper', 'team_id' => null,
        ]);
    };
    $this->trailer = function (Tour $tour): void {
        $trailer = Trailer::factory()->forOrganization($this->organization)->create();
        DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);
    };
    $this->equipment = function (Tour $tour): void {
        $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();
        DB::table('tour_handling_equipment')->insert([
            'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'handling_equipment_id' => $equipment->id,
        ]);
    };
});

it('deletes a tour with a crew member', function (): void {
    $tour = Tour::factory()->forOrganization($this->organization)->create();
    ($this->crew)($tour);

    ($this->delete)($tour)->assertNoContent();

    $this->assertDatabaseMissing('tours', ['id' => $tour->id]);
    $this->assertDatabaseMissing('tour_crew_members', ['tour_id' => $tour->id]);
});

it('deletes a tour with a trailer', function (): void {
    $tour = Tour::factory()->forOrganization($this->organization)->create();
    ($this->trailer)($tour);

    ($this->delete)($tour)->assertNoContent();

    $this->assertDatabaseMissing('tours', ['id' => $tour->id]);
    $this->assertDatabaseMissing('tour_trailers', ['tour_id' => $tour->id]);
});

it('deletes a tour with handling equipment', function (): void {
    $tour = Tour::factory()->forOrganization($this->organization)->create();
    ($this->equipment)($tour);

    ($this->delete)($tour)->assertNoContent();

    $this->assertDatabaseMissing('tours', ['id' => $tour->id]);
    $this->assertDatabaseMissing('tour_handling_equipment', ['tour_id' => $tour->id]);
});

it('deletes a cancelled tour with crew, trailer and equipment', function (): void {
    $tour = Tour::factory()->forOrganization($this->organization)->status(TourStatus::CANCELLED)->create();
    ($this->crew)($tour);
    ($this->trailer)($tour);
    ($this->equipment)($tour);

    ($this->delete)($tour)->assertNoContent();

    $this->assertDatabaseMissing('tours', ['id' => $tour->id]);
    $this->assertDatabaseHas('audit_logs', ['action' => 'tour.deleted', 'entity_id' => $tour->id]);
});
