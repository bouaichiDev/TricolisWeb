<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Tours\Actions\DepartTour;
use App\Modules\Tours\Enums\TourStatus;
use App\Shared\Support\AuditContext;
use Carbon\CarbonImmutable;

require_once __DIR__.'/TourCostScenario.php';

/** `resourcesCapturedAt` : la date du gel des ressources, sur la fiche seulement. */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->organization->update(['timezone' => 'Europe/Paris']);
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->tour = costTour($this, ['vehicle_id' => $vehicle->id, 'status' => TourStatus::PLANNED, 'tour_date' => '2026-03-15']);
    $this->api = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);
});

it('gives null before departure and the capture instant in the organization timezone after', function (): void {
    ($this->api)()->getJson("/api/v1/tours/{$this->tour->id}")->assertOk()->assertJsonPath('data.resourcesCapturedAt', null);

    app(DepartTour::class)->execute($this->tour, 'loaded', false, null, CarbonImmutable::parse('2026-03-15T06:30:00+00:00'),
        new AuditContext($this->organization->id), 'in_progress');

    ($this->api)()->getJson("/api/v1/tours/{$this->tour->id}")->assertOk()
        ->assertJsonPath('data.resourcesCapturedAt', '2026-03-15T07:30:00+01:00');
});

it('does not load the capture date on the tour list', function (): void {
    app(DepartTour::class)->execute($this->tour, 'loaded', false, null, CarbonImmutable::parse('2026-03-15T06:30:00+00:00'),
        new AuditContext($this->organization->id), 'in_progress');

    $rows = ($this->api)()->getJson('/api/v1/tours')->assertOk()->json('data');

    expect($rows)->not->toBeEmpty()->and($rows[0])->not->toHaveKey('resourcesCapturedAt');
});
