<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/*
 * Changer ou retirer le véhicule d'une tournée attelée rejuge l'attelage : la règle d'AttachTrailerToTour.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = fn (?string $coupling): Vehicle => Vehicle::factory()->forOrganization($this->organization)
        ->create(['coupling_type' => $coupling]);
    $this->tractor = ($this->vehicle)('fifth_wheel');
    $this->tour = Tour::factory()->forOrganization($this->organization)->create(['vehicle_id' => $this->tractor->id]);
    $this->hitch = function (Tour $tour): void {
        $trailer = Trailer::factory()->forOrganization($this->organization)->create(['coupling_type' => 'fifth_wheel']);
        DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);
    };
    $this->patch = fn (array $payload) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/tours/{$this->tour->id}", $payload);
});

it('refuses a vehicle that cannot tow the attached trailers', function (?string $coupling): void {
    ($this->hitch)($this->tour);

    ($this->patch)(['vehicleId' => ($this->vehicle)($coupling)->id])->assertStatus(422)
        ->assertJsonValidationErrors(['vehicleId' => 'Cette remorque ne peut pas être tractée par ce véhicule.']);

    expect($this->tour->fresh()->vehicle_id)->toBe($this->tractor->id);
})->with(['ball', null]);

it('refuses removing the vehicle of a tour with trailers', function (): void {
    ($this->hitch)($this->tour);

    ($this->patch)(['vehicleId' => null])->assertStatus(422)
        ->assertJsonValidationErrors(['vehicleId' => 'Dételez d’abord les remorques : une tournée sans véhicule ne peut pas les tracter.']);

    expect($this->tour->fresh()->vehicle_id)->toBe($this->tractor->id);
});

it('accepts another vehicle with the same coupling', function (): void {
    ($this->hitch)($this->tour);
    $other = ($this->vehicle)('fifth_wheel');

    ($this->patch)(['vehicleId' => $other->id])->assertOk()->assertJsonPath('data.vehicleId', $other->id);
});

it('lets a tour without trailers change or drop its vehicle freely', function (): void {
    ($this->patch)(['vehicleId' => ($this->vehicle)('ball')->id])->assertOk();
    ($this->patch)(['vehicleId' => null])->assertOk()->assertJsonPath('data.vehicleId', null);
});
