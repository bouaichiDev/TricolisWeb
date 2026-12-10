<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Tours\Models\Tour;
use Tests\Support\EligibilityFixtures as F;

/**
 * Permis : un véhicule qui porte une catégorie exige du chauffeur principal le
 * permis correspondant, valide à la date de la tournée.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->api = fn (string $method, string $uri, array $data = []) => $this->actingAs($this->user, 'sanctum')
        ->withHeaders(['X-Organization-Id' => $this->organization->id])->json($method, "/api/v1/{$uri}", $data);
    $this->truck = F::vehicle($this->organization, 'C');
    $this->driver = F::person($this->organization);
    $this->licence = fn (string $code, array $o = []) => F::grant($this->driver, F::qualification($this->organization, $code), $o);
    $this->create = fn (array $o = []) => ($this->api)('POST', 'tours', [
        'tourDate' => F::TOUR_DATE, 'agencyId' => Agency::factory()->create(['organization_id' => $this->organization->id])->id,
        'status' => 'draft', 'vehicleId' => $this->truck->id, 'driverId' => $this->driver->id, ...$o,
    ]);
});

it('refuses a C vehicle for a driver with only the B licence', function (): void {
    ($this->licence)('license_b');

    ($this->create)()->assertStatus(422)
        ->assertJsonValidationErrors(['driverId' => 'Le chauffeur n’a pas le permis C exigé par ce véhicule.']);
    expect(Tour::where('driver_id', $this->driver->id)->exists())->toBeFalse();
});

it('refuses a C licence expired the day before', function (): void {
    ($this->licence)('license_c', ['valid_to' => '2026-12-14']);

    ($this->create)()->assertStatus(422)->assertJsonValidationErrors('driverId');

    $tour = F::tour($this->organization, ['vehicle_id' => $this->truck->id, 'driver_id' => $this->driver->id]);
    expect(app(Eligibility::class)->driverLicence($tour)->missing)
        ->toBe([['qualificationCode' => 'license_c', 'name' => 'Permis C', 'reason' => 'expired']]);
});

it('accepts a valid C licence', function (): void {
    ($this->licence)('license_c', ['valid_to' => F::TOUR_DATE]);

    ($this->create)()->assertCreated();
});

it('does not check a vehicle without licence category', function (): void {
    ($this->create)(['vehicleId' => F::vehicle($this->organization)->id])->assertCreated();
});

it('does not check a tour without driver', function (): void {
    ($this->create)(['driverId' => null])->assertCreated();
});

it('refuses switching to a C vehicle on vehicleId', function (): void {
    ($this->licence)('license_b');
    $tour = F::tour($this->organization, ['driver_id' => $this->driver->id, 'vehicle_id' => F::vehicle($this->organization, 'B')->id]);

    ($this->api)('PATCH', "tours/{$tour->id}", ['vehicleId' => $this->truck->id])->assertStatus(422)
        ->assertJsonValidationErrors(['vehicleId' => 'Le chauffeur n’a pas le permis C exigé par ce véhicule.']);
});

it('refuses switching to a driver without the licence on driverId', function (): void {
    $tour = F::tour($this->organization, ['vehicle_id' => $this->truck->id]);

    ($this->api)('PATCH', "tours/{$tour->id}", ['driverId' => $this->driver->id])->assertStatus(422)
        ->assertJsonValidationErrors('driverId');
    expect($tour->fresh()->driver_id)->toBeNull();
});

it('refuses moving the tour past the end of the licence on tourDate', function (): void {
    ($this->licence)('license_c', ['valid_to' => F::TOUR_DATE]);
    $tour = F::tour($this->organization, ['vehicle_id' => $this->truck->id, 'driver_id' => $this->driver->id]);

    ($this->api)('PATCH', "tours/{$tour->id}", ['tourDate' => '2026-12-20'])->assertStatus(422)
        ->assertJsonValidationErrors('tourDate');
});

it('refuses a team whose lead would drive without the licence', function (): void {
    $tour = F::tour($this->organization, ['vehicle_id' => $this->truck->id]);
    $team = Team::factory()->forOrganization($this->organization)->create();
    TeamMember::create(['team_id' => $team->id, 'driver_id' => $this->driver->id, 'role' => TeamRole::Lead]);

    ($this->api)('POST', "tours/{$tour->id}/assign-team", ['teamId' => $team->id])->assertStatus(422)
        ->assertJsonValidationErrors(['teamId' => 'Le chauffeur n’a pas le permis C exigé par ce véhicule.']);
    expect($tour->fresh()->driver_id)->toBeNull();
});
