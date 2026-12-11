<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Actions\SeedUnavailabilityReasons;
use App\Modules\Resources\Models\ResourceUnavailability;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Types\Actions\SeedSystemTypes;
use Illuminate\Support\Facades\DB;
use Tests\Support\EligibilityFixtures as F;
use Tests\Support\UnavailabilityFixtures as U;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = F::vehicle($this->organization);
    $this->url = "/api/v1/resources/vehicle/{$this->vehicle->id}/unavailabilities";
    $this->post = fn (array $body, ?string $url = null) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)->postJson($url ?? $this->url, $body);
    $this->day = fn (string $from, string $to, array $extra = []) => U::body($this->organization, "2026-12-15T{$from}+01:00", "2026-12-15T{$to}+01:00", $extra);
});

it('declares a breakdown, stores UTC and reports the affected tour', function (): void {
    $tour = F::tour($this->organization, [
        'vehicle_id' => $this->vehicle->id, 'status' => TourStatus::PLANNED,
        'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 16:00:00',
    ]);

    ($this->post)(($this->day)('10:00:00', '18:00:00', ['comment' => 'Boîte de vitesses']))
        ->assertCreated()
        ->assertJsonPath('data.startsAt', '2026-12-15T10:00:00+01:00')
        ->assertJsonPath('data.comment', 'Boîte de vitesses')
        ->assertJsonPath('data.cancelledAt', null)
        ->assertJsonPath('meta.affectedTours.0.tourId', $tour->id)
        ->assertJsonPath('meta.affectedTours.0.tourNumber', $tour->tour_number);

    expect(DB::table('resource_unavailabilities')->value('starts_at'))->toBe('2026-12-15 09:00:00')
        ->and(AuditLog::where('action', 'resource.unavailability_declared')->count())->toBe(1);
});

it('accepts the declaration when no tour is concerned', function (): void {
    ($this->post)(($this->day)('10:00:00', '12:00:00'))->assertCreated()->assertJsonPath('meta.affectedTours', []);
});

it('refuses a reason from another organization', function (): void {
    $other = Organization::factory()->create();
    app(SeedSystemTypes::class)->execute($other->id);
    app(SeedUnavailabilityReasons::class)->execute($other->id);

    ($this->post)(U::body($other, '2026-12-15T10:00:00+01:00', '2026-12-15T12:00:00+01:00'))
        ->assertUnprocessable()->assertJsonValidationErrors('reasonId');
    ($this->post)(['reasonId' => 'x'] + ($this->day)('10:00:00', '12:00:00'))->assertUnprocessable()->assertJsonValidationErrors('reasonId');
});

it('refuses an end that is not after the start', function (string $to): void {
    ($this->post)(($this->day)('10:00:00', $to))->assertUnprocessable()->assertJsonValidationErrors('endsAt');
})->with(['same instant' => ['10:00:00'], 'before' => ['09:00:00']]);

it('refuses a date without an offset', function (): void {
    ($this->post)(U::body($this->organization, '2026-12-15T10:00:00', '2026-12-15T12:00:00+01:00'))
        ->assertUnprocessable()->assertJsonValidationErrors('startsAt');
});

it('cancels but keeps the row, with cancelledAt', function (): void {
    $id = ($this->post)(($this->day)('10:00:00', '12:00:00'))->json('data.id');
    $url = "/api/v1/resource-unavailabilities/{$id}/cancel";

    ($this->post)([], $url)->assertOk()->assertJsonPath('data.id', $id)->assertJsonPath('data.cancelledAt', fn ($v) => $v !== null);

    expect(ResourceUnavailability::count())->toBe(1)
        ->and(ResourceUnavailability::first()->cancelled_by)->toBe($this->user->id)
        ->and(AuditLog::where('action', 'resource.unavailability_cancelled')->count())->toBe(1);
    ($this->post)([], $url)->assertUnprocessable();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)->getJson($this->url)
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.cancelledAt', fn ($v) => $v !== null);
});

it('updates the period, the reason and the comment', function (): void {
    $id = ($this->post)(($this->day)('10:00:00', '12:00:00'))->json('data.id');
    $tour = F::tour($this->organization, ['vehicle_id' => $this->vehicle->id, 'planned_start_at' => '2026-12-15 13:00:00', 'planned_end_at' => '2026-12-15 15:00:00']);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/resource-unavailabilities/{$id}", ['endsAt' => '2026-12-15T16:00:00+01:00', 'reasonId' => U::reason($this->organization, 'sick')->id, 'comment' => null])
        ->assertOk()->assertJsonPath('data.endsAt', '2026-12-15T16:00:00+01:00')
        ->assertJsonPath('meta.affectedTours.0.tourId', $tour->id);

    expect(DB::table('resource_unavailabilities')->value('ends_at'))->toBe('2026-12-15 15:00:00')
        ->and(AuditLog::where('action', 'resource.unavailability_updated')->count())->toBe(1);
});

it('lists the unavailabilities of the resource only', function (): void {
    ($this->post)(($this->day)('10:00:00', '12:00:00'))->assertCreated();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson('/api/v1/resources/vehicle/'.F::vehicle($this->organization)->id.'/unavailabilities')->assertOk()->assertJsonCount(0, 'data');
});

it('answers 404 for a foreign or unknown resource', function (): void {
    $foreign = Vehicle::factory()->forOrganization(Organization::factory()->create())->create();
    ($this->post)(($this->day)('10:00:00', '12:00:00'), "/api/v1/resources/vehicle/{$foreign->id}/unavailabilities")->assertNotFound();
    ($this->post)(($this->day)('10:00:00', '12:00:00'), "/api/v1/resources/spaceship/{$this->vehicle->id}/unavailabilities")->assertNotFound();
});
