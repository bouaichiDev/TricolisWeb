<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Providers\Models\Provider;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->payload = fn (array $o = []): array => array_merge([
        'code' => 'DRV-INT',
        'firstName' => 'Karim',
        'lastName' => 'Alaoui',
        'email' => 'karim.alaoui@example.test',
        'status' => 'active',
    ], $o);
});

describe('internal drivers and helpers', function (): void {
    it('creates an internal driver without provider', function (): void {
        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/drivers', ($this->payload)())
            ->assertCreated()
            ->assertJsonPath('data.providerId', null)
            ->assertJsonPath('data.kind', 'driver');
    });

    it('creates a helper', function (): void {
        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/drivers', ($this->payload)(['kind' => 'helper']))
            ->assertCreated()
            ->assertJsonPath('data.kind', 'helper');

        $this->assertDatabaseHas('drivers', ['code' => 'DRV-INT', 'kind' => 'helper']);
    });

    it('refuses an unknown kind', function (): void {
        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/drivers', ($this->payload)(['kind' => 'passenger']))
            ->assertStatus(422)->assertJsonValidationErrors('kind');
    });

    it('refuses two people with the same code in the organization', function (): void {
        $first = Provider::factory()->forOrganization($this->organization)->create();
        $second = Provider::factory()->forOrganization($this->organization)->create();
        Driver::factory()->forProvider($first)->create(['code' => 'DRV-INT']);

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->postJson('/api/v1/drivers', ($this->payload)(['providerId' => $second->id]))
            ->assertStatus(422)->assertJsonValidationErrors('code');
    });

    it('refuses a helper as the main driver of a tour', function (): void {
        $helper = Driver::factory()->forOrganization($this->organization)->helper()->create();
        $tour = Tour::factory()->forOrganization($this->organization)->create();

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->patchJson("/api/v1/tours/{$tour->id}", ['driverId' => $helper->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors('driverId')
            ->assertJsonPath('errors.driverId.0', 'Un aide-chauffeur ne peut pas être le chauffeur principal d’une tournée.');
    });
});

describe('migration guard', function (): void {
    it('refuses to migrate when two drivers share a code in an organization', function (): void {
        $migration = require database_path('migrations/2026_12_08_100000_make_driver_provider_optional_and_add_kind.php');
        $a = Driver::factory()->forOrganization($this->organization)->withoutProvider()->create(['code' => 'DUP-1']);

        Schema::table('drivers', fn ($t) => $t->dropUnique(['organization_id', 'code']));

        try {
            $b = Driver::factory()->forOrganization($this->organization)->withoutProvider()->create(['code' => 'DUP-1']);

            expect(fn () => $migration->up())
                ->toThrow(RuntimeException::class, 'DUP-1');
            expect(Schema::hasColumn('drivers', 'kind'))->toBeTrue();
        } finally {
            DB::table('drivers')->whereIn('id', array_filter([$a->id, $b->id ?? null]))->delete();
            Schema::table('drivers', fn ($t) => $t->unique(['organization_id', 'code']));
        }
    });
});
