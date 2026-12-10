<?php

use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Tours\Enums\TourStatus;
use Tests\Support\EligibilityFixtures as F;
use Tests\Support\UnavailabilityFixtures as U;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = F::vehicle($this->organization);
    $this->url = "/api/v1/resources/vehicle/{$this->vehicle->id}/unavailabilities";
    $this->call = fn (string $method, string $url, array $body = [], $user = null) => $this->actingAs($user ?? $this->user, 'sanctum')
        ->withHeaders($this->headers)->json($method, $url, $body);
    $this->declare = fn (string $from, string $to, ?string $url = null) => ($this->call)('POST', $url ?? $this->url, U::body($this->organization, "2026-12-15T{$from}+01:00", "2026-12-15T{$to}+01:00"));
});

it('refuses an overlap with another active unavailability', function (): void {
    ($this->declare)('10:00:00', '12:00:00')->assertCreated();

    ($this->declare)('11:00:00', '13:00:00')->assertUnprocessable()->assertJsonValidationErrors('startsAt');
    ($this->declare)('09:00:00', '10:30:00')->assertUnprocessable()->assertJsonValidationErrors('startsAt');
    ($this->declare)('09:00:00', '14:00:00')->assertUnprocessable()->assertJsonValidationErrors('startsAt');
});

it('accepts touching boundaries', function (): void {
    ($this->declare)('10:00:00', '12:00:00')->assertCreated();
    ($this->declare)('12:00:00', '14:00:00')->assertCreated();
    ($this->declare)('08:00:00', '10:00:00')->assertCreated();
});

it('ignores a cancelled unavailability and other resources for the overlap', function (): void {
    $id = ($this->declare)('10:00:00', '12:00:00')->json('data.id');
    ($this->call)('POST', "/api/v1/resource-unavailabilities/{$id}/cancel")->assertOk();
    ($this->declare)('10:00:00', '12:00:00')->assertCreated();

    $other = F::vehicle($this->organization);
    ($this->declare)('10:00:00', '12:00:00', "/api/v1/resources/vehicle/{$other->id}/unavailabilities")->assertCreated();
});

it('refuses an update that overlaps another one but not itself', function (): void {
    $first = ($this->declare)('10:00:00', '12:00:00')->json('data.id');
    ($this->declare)('14:00:00', '16:00:00')->assertCreated();

    ($this->call)('PATCH', "/api/v1/resource-unavailabilities/{$first}", ['endsAt' => '2026-12-15T15:00:00+01:00'])
        ->assertUnprocessable()->assertJsonValidationErrors('startsAt');
    ($this->call)('PATCH', "/api/v1/resource-unavailabilities/{$first}", ['endsAt' => '2026-12-15T13:00:00+01:00'])->assertOk();
    ($this->call)('PATCH', "/api/v1/resource-unavailabilities/{$first}", ['endsAt' => '2026-12-15T09:00:00+01:00'])
        ->assertUnprocessable()->assertJsonValidationErrors('endsAt');
});

it('refuses to edit a cancelled unavailability', function (): void {
    $id = ($this->declare)('10:00:00', '12:00:00')->json('data.id');
    ($this->call)('POST', "/api/v1/resource-unavailabilities/{$id}/cancel")->assertOk();

    ($this->call)('PATCH', "/api/v1/resource-unavailabilities/{$id}", ['comment' => 'tard'])->assertUnprocessable();
});

it('reports a tour where the driver is only crew', function (): void {
    $tour = F::tour($this->organization, ['status' => TourStatus::CONFIRMED, 'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 16:00:00']);
    $person = F::person($this->organization);
    F::crew($tour, $person);

    ($this->declare)('15:00:00', '18:00:00', "/api/v1/resources/driver/{$person->id}/unavailabilities")
        ->assertCreated()->assertJsonPath('meta.affectedTours.0.tourId', $tour->id);
});

it('reports trailer and equipment tours, skipping cancelled, completed and non overlapping ones', function (): void {
    $hours = ['planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 16:00:00'];
    $tour = F::tour($this->organization, $hours);
    $trailer = F::trailer($this->organization, $tour);
    $equipment = F::equipment($this->organization, $tour);

    foreach ([TourStatus::CANCELLED, TourStatus::COMPLETED] as $status) {
        $closed = F::tour($this->organization, ['status' => $status, 'vehicle_id' => $this->vehicle->id, ...$hours]);
        F::crew($closed, F::person($this->organization));
    }
    F::tour($this->organization, ['vehicle_id' => $this->vehicle->id, 'planned_start_at' => '2026-12-15 17:00:00', 'planned_end_at' => '2026-12-15 20:00:00']);

    ($this->declare)('10:00:00', '18:00:00', "/api/v1/resources/trailer/{$trailer->id}/unavailabilities")
        ->assertCreated()->assertJsonPath('meta.affectedTours.0.tourId', $tour->id);
    ($this->declare)('10:00:00', '18:00:00', "/api/v1/resources/handling_equipment/{$equipment->id}/unavailabilities")
        ->assertCreated()->assertJsonPath('meta.affectedTours.0.tourId', $tour->id);
    ($this->declare)('10:00:00', '18:00:00')->assertCreated()->assertJsonCount(1, 'meta.affectedTours');
});

it('requires the availability permissions', function (): void {
    $m = OrganizationUser::factory()->forOrganization($this->organization)->create(['is_owner' => false]);
    $role = organizationRole($this->organization, 'reader');
    givePermissions($role, ['resources.availability.view', 'vehicles.view']);
    giveRoles($this->organization->id, $m->user_id, [$role]);

    ($this->call)('GET', $this->url, [], $m->user)->assertOk();
    ($this->call)('POST', $this->url, U::body($this->organization, '2026-12-15T10:00:00+01:00', '2026-12-15T12:00:00+01:00'), $m->user)->assertForbidden();
});
