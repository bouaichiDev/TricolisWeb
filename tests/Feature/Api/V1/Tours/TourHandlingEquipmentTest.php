<?php

use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->tour = Tour::factory()->forOrganization($this->organization)->create();
    $this->equipment = fn (array $o = []): HandlingEquipment => HandlingEquipment::factory()
        ->forOrganization($this->organization)->create($o);
    $this->loadOn = fn (Tour $tour, string $id) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/tours/{$tour->id}/handling-equipment", ['handlingEquipmentId' => $id]);
    $this->unload = fn (Tour $tour, string $id) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/tours/{$tour->id}/handling-equipment/{$id}");
    $this->link = fn (Tour $tour, HandlingEquipment $e) => DB::table('tour_handling_equipment')->insert([
        'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'handling_equipment_id' => $e->id,
    ]);
});

it('loads a piece of equipment and audits it', function (): void {
    $equipment = ($this->equipment)();

    ($this->loadOn)($this->tour, $equipment->id)->assertCreated()->assertJsonPath('data.handlingEquipmentId', $equipment->id);

    $this->assertDatabaseHas('tour_handling_equipment', ['tour_id' => $this->tour->id, 'handling_equipment_id' => $equipment->id]);
    $this->assertDatabaseHas('audit_logs', ['action' => 'tour.handling_equipment_loaded', 'entity_id' => $this->tour->id]);
});

it('refuses equipment already on another tour the same day', function (): void {
    $equipment = ($this->equipment)();
    $other = Tour::factory()->forOrganization($this->organization)->create(['tour_date' => $this->tour->tour_date]);
    ($this->link)($other, $equipment);

    ($this->loadOn)($this->tour, $equipment->id)->assertStatus(422)
        ->assertJsonValidationErrors(['handlingEquipmentId' => "{$equipment->code} n’est pas disponible : affecté à la tournée {$other->tour_number} ("]);
});

it('accepts equipment held by a cancelled tour or another day', function (): void {
    $equipment = ($this->equipment)();
    $cancelled = Tour::factory()->forOrganization($this->organization)->status(TourStatus::CANCELLED)
        ->create(['tour_date' => $this->tour->tour_date]);
    $otherDay = Tour::factory()->forOrganization($this->organization)->create(['tour_date' => now()->addDays(3)->toDateString()]);
    ($this->link)($cancelled, $equipment);
    ($this->link)($otherDay, $equipment);

    ($this->loadOn)($this->tour, $equipment->id)->assertCreated();
});

it('refuses loading the same equipment twice on a tour', function (): void {
    $equipment = ($this->equipment)();
    ($this->loadOn)($this->tour, $equipment->id)->assertCreated();

    ($this->loadOn)($this->tour, $equipment->id)->assertStatus(422)
        ->assertJsonValidationErrors(['handlingEquipmentId' => 'Cet engin est déjà embarqué sur cette tournée.']);
});

it('refuses equipment of another organization', function (): void {
    ($this->loadOn)($this->tour, HandlingEquipment::factory()->create()->id)->assertStatus(422)
        ->assertJsonValidationErrors('handlingEquipmentId');
});

it('refuses to change the equipment of a closed tour', function (TourStatus $status): void {
    $tour = Tour::factory()->forOrganization($this->organization)->status($status)->create();
    $equipment = ($this->equipment)();
    ($this->link)($tour, $equipment);
    $message = 'Cette tournée est clôturée : ses engins ne changent plus.';

    ($this->loadOn)($tour, ($this->equipment)()->id)->assertStatus(422)
        ->assertJsonValidationErrors(['handlingEquipmentId' => $message]);
    ($this->unload)($tour, $equipment->id)->assertStatus(422)
        ->assertJsonValidationErrors(['handlingEquipmentId' => $message]);
})->with([TourStatus::COMPLETED, TourStatus::CANCELLED]);

it('unloads equipment and audits it', function (): void {
    $equipment = ($this->equipment)();
    ($this->link)($this->tour, $equipment);

    ($this->unload)($this->tour, $equipment->id)->assertNoContent();

    $this->assertDatabaseMissing('tour_handling_equipment', ['handling_equipment_id' => $equipment->id]);
    $this->assertDatabaseHas('audit_logs', ['action' => 'tour.handling_equipment_unloaded', 'entity_id' => $this->tour->id]);
});

it('returns 404 when unloading equipment that is not on the tour', function (): void {
    ($this->unload)($this->tour, ($this->equipment)()->id)->assertNotFound();
});
