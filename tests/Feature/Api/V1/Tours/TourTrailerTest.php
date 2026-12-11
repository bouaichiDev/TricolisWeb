<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Providers\Models\Provider;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['coupling_type' => 'fifth_wheel']);
    $this->tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $this->vehicle->id]);
    $this->trailer = fn (array $o = []): Trailer => Trailer::factory()->forOrganization($this->organization)->create($o);
    $this->attach = fn (Tour $tour, string $id) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/tours/{$tour->id}/trailers", ['trailerId' => $id]);
    $this->link = fn (Tour $tour, Trailer $trailer, int $position = 1) => DB::table('tour_trailers')->insert([
        'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'trailer_id' => $trailer->id, 'position' => $position,
    ]);
});

describe('attaching a trailer', function (): void {
    it('attaches a compatible trailer at position 1', function (): void {
        $trailer = ($this->trailer)();

        ($this->attach)($this->tour, $trailer->id)->assertCreated()
            ->assertJsonPath('data.position', 1)->assertJsonPath('data.trailerId', $trailer->id);

        $this->assertDatabaseHas('tour_trailers', ['tour_id' => $this->tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'tour.trailer_attached', 'entity_type' => 'tour', 'entity_id' => $this->tour->id]);
    });

    it('attaches a second trailer at position 2', function (): void {
        ($this->link)($this->tour, ($this->trailer)());

        ($this->attach)($this->tour, ($this->trailer)()->id)->assertCreated()->assertJsonPath('data.position', 2);
    });

    it('refuses a tour without a vehicle', function (): void {
        $tour = Tour::factory()->forOrganization($this->organization)->create();

        ($this->attach)($tour, ($this->trailer)()->id)->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => 'Affectez d’abord un véhicule à la tournée.']);
    });

    it('refuses a trailer with another coupling type', function (): void {
        ($this->attach)($this->tour, ($this->trailer)(['coupling_type' => 'ball'])->id)->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => 'Cette remorque ne peut pas être tractée par ce véhicule.']);
    });

    it('refuses a vehicle without coupling type', function (): void {
        $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['coupling_type' => null]);
        $tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $vehicle->id]);

        ($this->attach)($tour, ($this->trailer)()->id)->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => 'Cette remorque ne peut pas être tractée par ce véhicule.']);
    });

    it('refuses a trailer of another provider than the tour', function (): void {
        $provider = Provider::factory()->forOrganization($this->organization)->create();
        $vehicle = Vehicle::factory()->forProvider($provider)->create(['coupling_type' => 'fifth_wheel']);
        $tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $vehicle->id, 'provider_id' => $provider->id]);

        ($this->attach)($tour, ($this->trailer)()->id)->assertStatus(422)->assertJsonValidationErrors('trailerId');
    });

    it('refuses a trailer of another organization', function (): void {
        ($this->attach)($this->tour, Trailer::factory()->create()->id)->assertStatus(422)->assertJsonValidationErrors('trailerId');
    });

    it('refuses attaching the same trailer twice to the same tour', function (): void {
        $trailer = ($this->trailer)();
        ($this->attach)($this->tour, $trailer->id)->assertCreated();

        ($this->attach)($this->tour, $trailer->id)->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => 'Cette remorque est déjà attelée à cette tournée.']);
    });

    it('refuses a third trailer', function (): void {
        ($this->link)($this->tour, ($this->trailer)(), 1);
        ($this->link)($this->tour, ($this->trailer)(), 2);

        ($this->attach)($this->tour, ($this->trailer)()->id)->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => 'Un ensemble roulant compte au plus deux remorques.']);
    });

    it('refuses a trailer already on another tour of the same day', function (): void {
        $trailer = ($this->trailer)();
        $other = Tour::factory()->forOrganization($this->organization)->create(['tour_date' => $this->tour->tour_date]);
        ($this->link)($other, $trailer);

        ($this->attach)($this->tour, $trailer->id)->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => "{$trailer->registration_number} n’est pas disponible : affecté à la tournée {$other->tour_number} ("]);
    });

    it('accepts a trailer held by a cancelled tour or another day', function (): void {
        $trailer = ($this->trailer)();
        $cancelled = Tour::factory()->forOrganization($this->organization)
            ->status(TourStatus::CANCELLED)->create(['tour_date' => $this->tour->tour_date]);
        $otherDay = Tour::factory()->forOrganization($this->organization)
            ->create(['tour_date' => now()->addDays(3)->toDateString()]);
        ($this->link)($cancelled, $trailer);
        ($this->link)($otherDay, $trailer);

        ($this->attach)($this->tour, $trailer->id)->assertCreated();
    });

    it('refuses a closed tour', function (TourStatus $status): void {
        $tour = Tour::factory()->forOrganization($this->organization)->status($status)->create(['vehicle_id' => $this->vehicle->id]);

        ($this->attach)($tour, ($this->trailer)()->id)->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => 'Cette tournée est clôturée : son ensemble roulant ne change plus.']);
    })->with([TourStatus::COMPLETED, TourStatus::CANCELLED]);
});

describe('detaching a trailer', function (): void {
    it('detaches it', function (): void {
        $trailer = ($this->trailer)();
        ($this->link)($this->tour, $trailer);

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->deleteJson("/api/v1/tours/{$this->tour->id}/trailers/{$trailer->id}")->assertNoContent();

        $this->assertDatabaseMissing('tour_trailers', ['tour_id' => $this->tour->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'tour.trailer_detached', 'entity_type' => 'tour', 'entity_id' => $this->tour->id]);
    });

    it('refuses to detach from a closed tour', function (): void {
        $trailer = ($this->trailer)();
        $tour = Tour::factory()->forOrganization($this->organization)->status(TourStatus::COMPLETED)->create();
        ($this->link)($tour, $trailer);

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->deleteJson("/api/v1/tours/{$tour->id}/trailers/{$trailer->id}")->assertStatus(422);
    });

    it('returns 404 for a trailer not attached to the tour', function (): void {
        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->deleteJson("/api/v1/tours/{$this->tour->id}/trailers/".($this->trailer)()->id)->assertNotFound();
    });
});
