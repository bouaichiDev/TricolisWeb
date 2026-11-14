<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Planning\Models\TourOptimizationProposal;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Tests\Support\TomTomPlanning;
use Tests\Support\TomTomTours;

/**
 * Accepter une proposition : l'ordre passe par le réordonnancement existant (audité).
 * Refus : tournée modifiée depuis le calcul (409 `stale_proposal`), commencée (409),
 * confirmée sans `confirm: true` (422), proposition remplacée ou expirée (409),
 * contrainte bloquante (409), autre organisation (404).
 */
beforeEach(function (): void {
    // Les tournées de test partent le 10/11/2026 : l'horloge est figée la veille.
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    Queue::fake();
    TomTomTours::enable();
    TomTomPlanning::fakeMatrix(TomTomPlanning::line([0, 3, 1, 2]));
    $this->organization = authOrganization();
    $this->api = fn () => TomTomPlanning::admin($this, $this->organization);
    $this->stopIds = fn ($tour): array => $tour->stops()->orderBy('sequence')->pluck('id')->all();
    $this->propose = fn ($tour): string => ($this->api)()->postJson("/api/v1/tours/{$tour->id}/optimization-proposals")
        ->assertCreated()->json('data.id');
    $this->accept = fn (string $proposal, array $body = []) => ($this->api)()
        ->postJson("/api/v1/optimization-proposals/{$proposal}/accept", $body);
    $this->tour = fn (array $attributes = []) => TomTomTours::tour(
        $this->organization, [['minutes' => 10], ['minutes' => 10], ['minutes' => 10]], $attributes,
    );
});

it('applique l’ordre proposé et l’audite', function (): void {
    $tour = ($this->tour)();
    [$s1, $s2, $s3] = ($this->stopIds)($tour);
    $proposal = ($this->propose)($tour);

    ($this->accept)($proposal)->assertOk()
        ->assertJsonPath('data.status', 'accepted')
        ->assertJsonPath('data.proposed.sequence', [$s2, $s3, $s1]);

    expect(($this->stopIds)($tour))->toBe([$s2, $s3, $s1])
        ->and(TourOptimizationProposal::find($proposal)->accepted_by)->toBe(authUser()->id)
        ->and(AuditLog::where('entity_id', $tour->id)->where('action', 'tour.optimization_accepted')->exists())->toBeTrue()
        ->and(AuditLog::where('entity_id', $tour->id)->where('action', 'tour_stop.reordered')->exists())->toBeTrue();
});

it('accepte aussi par la route imbriquée, mais pas sous une autre tournée', function (): void {
    $tour = ($this->tour)();
    $other = ($this->tour)();
    [$s1, $s2, $s3] = ($this->stopIds)($tour);
    $proposal = ($this->propose)($tour);

    ($this->api)()->postJson("/api/v1/tours/{$other->id}/optimization-proposals/{$proposal}/accept")->assertNotFound();
    ($this->api)()->postJson("/api/v1/tours/{$tour->id}/optimization-proposals/{$proposal}/accept")->assertOk();

    expect(($this->stopIds)($tour))->toBe([$s2, $s3, $s1]);
});

it('refuse une proposition périmée : la tournée a changé depuis le calcul', function (): void {
    $tour = ($this->tour)();
    $before = ($this->stopIds)($tour);
    $proposal = ($this->propose)($tour);
    TourStopService::where('tour_stop_id', $before[1])->sole()->orderService->update(['required_time_minutes' => 30]);

    ($this->accept)($proposal)->assertConflict()->assertJsonPath('errors.code', 'stale_proposal');

    expect(($this->stopIds)($tour))->toBe($before)
        ->and(TourOptimizationProposal::find($proposal)->status)->toBe('pending');
});

it('refuse une tournée commencée', function (): void {
    $tour = ($this->tour)();
    $before = ($this->stopIds)($tour);
    $proposal = ($this->propose)($tour);
    $tour->update(['status' => 'in_progress']);

    ($this->accept)($proposal)->assertConflict()->assertJsonPath('errors.code', 'tour_started');

    expect(($this->stopIds)($tour))->toBe($before);
});

it('exige confirm: true sur une tournée confirmée', function (): void {
    $tour = ($this->tour)(['status' => 'confirmed']);
    [$s1, $s2, $s3] = ($this->stopIds)($tour);
    $proposal = ($this->propose)($tour);

    ($this->accept)($proposal)->assertUnprocessable()->assertJsonPath('errors.code', 'confirmation_required');
    expect(($this->stopIds)($tour))->toBe([$s1, $s2, $s3]);

    ($this->accept)($proposal, ['confirm' => true])->assertOk()->assertJsonPath('data.status', 'accepted');
    expect(($this->stopIds)($tour))->toBe([$s2, $s3, $s1]);
});

it('refuse une proposition remplacée, déjà acceptée ou expirée', function (): void {
    $tour = ($this->tour)();
    $first = ($this->propose)($tour);
    $second = ($this->propose)($tour);

    ($this->accept)($first)->assertConflict()->assertJsonPath('errors.code', 'proposal_closed');

    $this->travel(61)->minutes();
    ($this->accept)($second)->assertConflict()->assertJsonPath('errors.code', 'proposal_expired');
});

it('refuse une proposition qui garde une contrainte bloquante (capacité)', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 100, 'volume_capacity' => 0]);
    $tour = TomTomTours::tour($this->organization, [
        ['minutes' => 10, 'weight' => 80], ['minutes' => 10, 'weight' => 80], ['minutes' => 10],
    ], ['vehicle_id' => $vehicle->id]);
    $before = ($this->stopIds)($tour);
    $proposal = ($this->propose)($tour);

    // 160 kg au départ pour 100 kg de charge utile : aucun ordre ne le répare.
    // Sans droit de conservation, seul l'indicateur est rangé, sans aucun chiffre TomTom.
    expect(TourOptimizationProposal::find($proposal))->proposed_metrics->toBe([])
        ->and(TourOptimizationProposal::find($proposal)->gains)->toHaveKeys(['improved', 'blocking'])->toHaveCount(2)->toMatchArray(['blocking' => true]);
    ($this->accept)($proposal)->assertConflict()->assertJsonPath('errors.code', 'blocking_constraints');
    expect(($this->stopIds)($tour))->toBe($before);
});

it('cache la proposition d’une autre organisation (404) et refuse un membre sans droit (403)', function (): void {
    $foreignTour = TomTomTours::tour(Organization::factory()->create(), [['minutes' => 10], ['minutes' => 10]]);
    $foreign = TourOptimizationProposal::create([
        'organization_id' => $foreignTour->organization_id, 'tour_id' => $foreignTour->id, 'base_hash' => str_repeat('0', 64),
        'provider' => 'tomtom', 'status' => 'pending', 'current_sequence' => [], 'proposed_sequence' => [],
        'current_metrics' => [], 'proposed_metrics' => [], 'gains' => [], 'locked_stop_ids' => [], 'expires_at' => now()->addHour(),
    ]);
    ($this->accept)($foreign->id)->assertNotFound();
    expect($foreign->fresh()->status)->toBe('pending');

    $tour = ($this->tour)();
    $before = ($this->stopIds)($tour);
    $proposal = ($this->propose)($tour);
    TomTomPlanning::powerless($this, $this->organization)
        ->postJson("/api/v1/optimization-proposals/{$proposal}/accept")->assertForbidden();

    expect(($this->stopIds)($tour))->toBe($before);
});
