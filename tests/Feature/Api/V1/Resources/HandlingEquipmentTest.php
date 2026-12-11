<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Models\Tour;
use App\Modules\Types\Models\Type;
use App\Modules\Types\Models\TypeItem;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->type = fn (): TypeItem => TypeItem::factory()->state(['organization_id' => $this->organization->id])
        ->ofSystemType('handling_equipment')->create();
    $this->api = fn (string $method, string $uri, array $data = []) => $this->actingAs($this->user, 'sanctum')
        ->withHeaders($this->headers)->json($method, "/api/v1/{$uri}", $data);
    $this->payload = fn (array $o = []): array => [
        'handlingTypeId' => ($this->type)()->id, 'code' => 'TRANSPAL-1', 'name' => 'Transpalette',
        'weightKg' => 85, 'occupiedVolumeM3' => '0.5', 'occupiedFloorM' => '1.2', 'status' => 'active', ...$o,
    ];
});

it('creates the handling equipment type for every organization', function (): void {
    expect(Type::where('organization_id', $this->organization->id)->where('code', 'handling_equipment')->value('name'))
        ->toBe('Type d’engin de manutention');
});

it('creates, shows, updates and lists equipment', function (): void {
    $id = ($this->api)('POST', 'handling-equipment', ($this->payload)())->assertCreated()
        ->assertJsonPath('data.code', 'TRANSPAL-1')->assertJsonPath('data.occupiedVolumeM3', '0.5000')->json('data.id');

    ($this->api)('GET', "handling-equipment/{$id}")->assertOk()->assertJsonPath('data.weightKg', 85);
    ($this->api)('PATCH', "handling-equipment/{$id}", ['name' => 'Gerbeur'])->assertOk()->assertJsonPath('data.name', 'Gerbeur');
    ($this->api)('GET', 'handling-equipment')->assertOk()->assertJsonPath('data.0.id', $id);

    foreach (['created', 'updated'] as $verb) {
        $this->assertDatabaseHas('audit_logs', ['action' => "handling_equipment.{$verb}", 'entity_id' => $id]);
    }
});

it('refuses a duplicate code in the same organization only', function (): void {
    ($this->api)('POST', 'handling-equipment', ($this->payload)())->assertCreated();
    HandlingEquipment::factory()->create(['code' => 'AUTRE-1']);

    ($this->api)('POST', 'handling-equipment', ($this->payload)())->assertStatus(422)->assertJsonValidationErrors('code');
    ($this->api)('POST', 'handling-equipment', ($this->payload)(['code' => 'AUTRE-1']))->assertCreated();
});

it('refuses a type or a depot of another organization', function (): void {
    $foreignType = TypeItem::factory()->ofSystemType('handling_equipment')->create();
    $foreignDepot = Depot::factory()->create();

    ($this->api)('POST', 'handling-equipment', ($this->payload)(['handlingTypeId' => $foreignType->id]))
        ->assertStatus(422)->assertJsonValidationErrors('handlingTypeId');
    ($this->api)('POST', 'handling-equipment', ($this->payload)(['depotId' => $foreignDepot->id]))
        ->assertStatus(422)->assertJsonValidationErrors('depotId');
});

it('hides equipment of another organization', function (): void {
    $foreign = HandlingEquipment::factory()->create();

    ($this->api)('GET', "handling-equipment/{$foreign->id}")->assertNotFound();
});

it('deletes unused equipment and audits it', function (): void {
    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();

    ($this->api)('DELETE', "handling-equipment/{$equipment->id}")->assertNoContent();

    $this->assertDatabaseMissing('handling_equipment', ['id' => $equipment->id]);
    $this->assertDatabaseHas('audit_logs', ['action' => 'handling_equipment.deleted', 'entity_id' => $equipment->id]);
});

it('refuses to delete loaded equipment with a 409', function (): void {
    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();
    $tour = Tour::factory()->forOrganization($this->organization)->create();
    DB::table('tour_handling_equipment')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'handling_equipment_id' => $equipment->id]);

    ($this->api)('DELETE', "handling-equipment/{$equipment->id}")->assertStatus(409)
        ->assertJsonPath('message', 'Cet engin est embarqué sur une tournée.');
    $this->assertDatabaseHas('handling_equipment', ['id' => $equipment->id]);
});
