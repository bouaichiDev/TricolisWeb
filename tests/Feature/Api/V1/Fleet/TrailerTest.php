<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Providers\Models\Provider;
use App\Modules\Tours\Models\Tour;
use App\Modules\Types\Models\TypeItem;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->type = TypeItem::factory()->forOrganization($this->organization)->ofSystemType('trailer')->create();
    $this->payload = fn (array $o = []): array => array_merge([
        'trailerTypeId' => $this->type->id,
        'code' => 'REM-01',
        'registrationNumber' => 'ZH-4455',
        'couplingType' => 'fifth_wheel',
        'payloadCapacity' => 24000,
        'volumeCapacity' => 90,
        'palletCapacity' => 33,
        'status' => 'active',
        'lengthM' => 13.6,
    ], $o);
});

describe('trailers CRUD', function (): void {
    it('creates a trailer of the active organization', function (): void {
        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/trailers', ($this->payload)())
            ->assertCreated()
            ->assertJsonPath('data.couplingType', 'fifth_wheel')
            ->assertJsonPath('data.organizationId', $this->organization->id)
            ->assertJsonPath('data.palletCapacity', 33);

        $this->assertDatabaseHas('audit_logs', ['action' => 'trailer.created', 'entity_type' => 'trailer']);
    });

    it('reads, updates, lists and deletes a trailer', function (): void {
        $trailer = Trailer::factory()->forOrganization($this->organization)->ofType($this->type)->create();
        $request = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);

        $request()->getJson("/api/v1/trailers/{$trailer->id}")->assertOk();
        $request()->getJson('/api/v1/trailers')->assertOk()->assertJsonPath('data.0.id', $trailer->id);
        $request()->patchJson("/api/v1/trailers/{$trailer->id}", ['status' => 'maintenance', 'couplingType' => 'ball'])
            ->assertOk()->assertJsonPath('data.status', 'maintenance')->assertJsonPath('data.couplingType', 'ball');
        $request()->deleteJson("/api/v1/trailers/{$trailer->id}")->assertNoContent();

        $this->assertDatabaseHas('audit_logs', ['action' => 'trailer.updated', 'entity_type' => 'trailer']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'trailer.deleted', 'entity_type' => 'trailer']);
    });
});

describe('trailers invariants', function (): void {
    it('refuses a trailer type of another organization', function (): void {
        $foreignType = TypeItem::factory()->ofSystemType('trailer')->create();

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/trailers', ($this->payload)(['trailerTypeId' => $foreignType->id]))
            ->assertStatus(422)->assertJsonValidationErrors('trailerTypeId');
    });

    it('refuses a vehicle type used as trailer type', function (): void {
        $vehicleType = TypeItem::factory()->forOrganization($this->organization)->ofSystemType('vehicle')->create();

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/trailers', ($this->payload)(['trailerTypeId' => $vehicleType->id]))
            ->assertStatus(422)->assertJsonValidationErrors('trailerTypeId');
    });

    it('refuses a provider of another organization', function (): void {
        $foreignProvider = Provider::factory()->create();

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/trailers', ($this->payload)(['providerId' => $foreignProvider->id]))
            ->assertStatus(422)->assertJsonValidationErrors('providerId');
    });

    it('requires a coupling type and rejects out-of-range dimensions with 422', function (): void {
        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/trailers', ($this->payload)(['couplingType' => null, 'lengthM' => 1000, 'widthM' => 100]))
            ->assertStatus(422)->assertJsonValidationErrors(['couplingType', 'lengthM', 'widthM']);
    });

    it('hides the trailers of another organization', function (): void {
        $foreign = Trailer::factory()->create();

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->getJson("/api/v1/trailers/{$foreign->id}")->assertNotFound();
    });

    it('refuses to delete a trailer used by a tour', function (): void {
        $trailer = Trailer::factory()->forOrganization($this->organization)->ofType($this->type)->create();
        $tour = Tour::factory()->forOrganization($this->organization)->create();
        DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->deleteJson("/api/v1/trailers/{$trailer->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Cette remorque est attelée à une tournée.');
    });
});
