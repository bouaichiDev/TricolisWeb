<?php

use App\Modules\Orders\Models\Order;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Planning\Models\TourOptimizationProposal;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\Support\TomTomPlanning;
use Tests\Support\TomTomTours;

/**
 * Proposer un ordre des arrêts : une matrice TomTom, le solveur maison, les gains
 * avant/après. **La tournée n'est pas modifiée.** Contraintes : arrêts verrouillés,
 * créneaux, chargement avant livraison (précédence).
 *
 * Matrice « en ligne » : dépôt en 0, arrêt 1 en 3, arrêt 2 en 1, arrêt 3 en 2.
 * Ordre actuel 1-2-3 : 820 s ; optimum libre 2-3-1 : 610 s (distance = durée × 10 m).
 */
beforeEach(function (): void {
    // Les tournées de test partent le 10/11/2026 : l'horloge est figée la veille.
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    Queue::fake();
    TomTomTours::enable();
    $this->organization = authOrganization();
    $this->propose = fn ($tour, array $body = []) => TomTomPlanning::admin($this, $this->organization)
        ->postJson("/api/v1/tours/{$tour->id}/optimization-proposals", $body);
    $this->stopIds = fn ($tour): array => $tour->stops()->orderBy('sequence')->pluck('id')->all();
    // Un faux enregistré l'emporte sur les suivants : chaque test choisit le sien.
    $this->fakeLine = fn () => TomTomPlanning::fakeMatrix(TomTomPlanning::line([0, 3, 1, 2]));
});

it('ne range que l’ordre des arrêts sans droit de conservation, et tous les chiffres avec', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10], ['minutes' => 10]]);
    ($this->fakeLine)();

    $data = ($this->propose)($tour)->assertCreated()->json('data');
    $stored = TourOptimizationProposal::findOrFail($data['id']);

    expect($data['gains']['distanceMeters'])->toBe(2100)
        ->and($stored->current_metrics)->toBe([])->and($stored->proposed_metrics)->toBe([])
        ->and($stored->gains)->toEqual(['improved' => true, 'blocking' => false])
        ->and($stored->proposed_sequence)->toBe($data['proposed']['sequence']);

    config(['services.tomtom.storage_rights' => ['proposal_metrics']]);
    $kept = TourOptimizationProposal::findOrFail(($this->propose)($tour)->assertCreated()->json('data.id'));
    expect($kept->gains['distanceMeters'])->toBe(2100)->and($kept->proposed_metrics['distanceMeters'])->toBe(6100);
});

it('propose un ordre plus court avec ses gains, sans toucher la tournée', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10], ['minutes' => 10]]);
    [$s1, $s2, $s3] = ($this->stopIds)($tour);
    ($this->fakeLine)();

    $data = ($this->propose)($tour)->assertCreated()->json('data');

    expect($data['status'])->toBe('pending')
        ->and($data['provider'])->toBe('tomtom')
        ->and($data['current']['sequence'])->toBe([$s1, $s2, $s3])
        ->and($data['proposed']['sequence'])->toBe([$s2, $s3, $s1])
        ->and($data['current'])->toMatchArray(['drivingSeconds' => 820, 'distanceMeters' => 8200, 'serviceSeconds' => 1800])
        ->and($data['proposed'])->toMatchArray(['drivingSeconds' => 610, 'distanceMeters' => 6100, 'latenessSeconds' => 0])
        ->and($data['gains'])->toMatchArray([
            'distanceMeters' => 2100, 'drivingSeconds' => 210, 'durationSeconds' => 210, 'improved' => true,
        ])
        ->and($data['lockedStopIds'])->toBe([])
        ->and($data['expiresAt'])->toBe(now()->addHour()->toIso8601String())
        ->and(($this->stopIds)($tour))->toBe([$s1, $s2, $s3])
        ->and(json_encode($data))->not->toContain(TomTomTours::KEY);

    // Une seule matrice synchrone : dépôt + 3 arrêts en origines et destinations.
    Http::assertSentCount(1);
    Http::assertSent(fn (Request $request): bool => str_contains($request->url(), 'routing/matrix/2')
        && count($request->data()['origins']) === 4 && count($request->data()['destinations']) === 4);
});

it('garde à leur place les arrêts verrouillés', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10], ['minutes' => 10]]);
    [$s1, $s2, $s3] = ($this->stopIds)($tour);
    ($this->fakeLine)();

    $data = ($this->propose)($tour, ['lockedStopIds' => [$s1]])->assertCreated()->json('data');

    // Sans verrou, l'arrêt 1 finirait la tournée ; verrouillé, il reste premier.
    expect($data['proposed']['sequence'])->toBe([$s1, $s3, $s2])
        ->and($data['proposed']['drivingSeconds'])->toBe(630)
        ->and($data['lockedStopIds'])->toBe([$s1]);
});

it('respecte un créneau serré plutôt que le trajet le plus court', function (): void {
    $tour = TomTomTours::tour($this->organization, [
        ['minutes' => 10], ['minutes' => 10],
        ['minutes' => 10, 'from' => '2026-11-10 08:00:00', 'to' => '2026-11-10 08:04:00'],
    ]);
    [$s1, $s2, $s3] = ($this->stopIds)($tour);
    ($this->fakeLine)();

    $data = ($this->propose)($tour)->assertCreated()->json('data');

    // Ordre actuel : l'arrêt 3 arrive à 08:30:10, 1 570 s après la fermeture.
    expect($data['proposed']['sequence'])->toBe([$s3, $s1, $s2])
        ->and($data['proposed']['latenessSeconds'])->toBe(0)
        ->and($data['current']['latenessSeconds'])->toBe(1570)
        ->and($data['gains']['latenessSeconds'])->toBe(1570);
});

it('place le chargement d’une commande avant sa livraison', function (): void {
    $settings = $this->organization->settings ?? [];
    data_set($settings, 'planning.loadingServiceCodes', ['CHG-OPT']);
    $this->organization->forceFill(['settings' => $settings])->save();
    $order = Order::factory()->create(['organization_id' => $this->organization->id]);
    $tour = TomTomTours::tour($this->organization, [
        ['minutes' => 10, 'code' => 'CHG-OPT', 'order' => $order],
        ['minutes' => 10, 'order' => $order],
        ['minutes' => 10],
    ]);
    [$s1, $s2, $s3] = ($this->stopIds)($tour);
    ($this->fakeLine)();

    $data = ($this->propose)($tour)->assertCreated()->json('data');

    // L'optimum libre (2-3-1) livrerait avant de charger : 3-1-2 est le meilleur ordre permis.
    expect($data['proposed']['sequence'])->toBe([$s3, $s1, $s2])
        ->and($data['proposed']['drivingSeconds'])->toBe(620)
        ->and($data['proposed']['violations'])->toBe(['precedence' => 0, 'capacity' => 0, 'unreachable' => 0]);
});

it('garde l’ordre actuel quand il est déjà le meilleur', function (): void {
    TomTomPlanning::fakeMatrix(TomTomPlanning::line([0, 1, 2, 3]));
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10], ['minutes' => 10]]);

    $data = ($this->propose)($tour)->assertCreated()->json('data');

    expect($data['proposed']['sequence'])->toBe($data['current']['sequence'])
        ->and($data['gains'])->toMatchArray(['distanceMeters' => 0, 'drivingSeconds' => 0, 'durationSeconds' => 0, 'improved' => false]);
});

it('remplace la proposition encore ouverte par la nouvelle', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10], ['minutes' => 10]]);
    ($this->fakeLine)();

    $first = ($this->propose)($tour)->assertCreated()->json('data.id');
    $second = ($this->propose)($tour)->assertCreated()->json('data.id');

    expect(TourOptimizationProposal::find($first)->status)->toBe('superseded')
        ->and(TourOptimizationProposal::find($second)->status)->toBe('pending');
});

it('refuse ce qui ne s’optimise pas, avec un code stable', function (): void {
    $single = TomTomTours::tour($this->organization, [['minutes' => 10]]);
    ($this->propose)($single)->assertUnprocessable()->assertJsonPath('errors.code', 'nothing_to_optimize');

    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);
    ($this->propose)($tour, ['lockedStopIds' => [(string) str()->ulid()]])->assertUnprocessable()->assertJsonStructure(['errors' => ['lockedStopIds']]);

    config(['services.tomtom.key' => null]);
    ($this->propose)($tour)->assertUnprocessable()->assertJsonPath('errors.code', 'optimization_requires_tomtom');

    Http::assertNothingSent();
    expect(TourOptimizationProposal::count())->toBe(0);
});

it('rend 429 sans clé quand le quota TomTom est épuisé', function (): void {
    Http::fake(['api.tomtom.com/*' => Http::response(['error' => 'Too many requests'], 429)]);
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);

    $response = ($this->propose)($tour)->assertStatus(429)->assertJsonPath('errors.code', 'quota_exceeded');

    expect($response->getContent())->not->toContain(TomTomTours::KEY)
        ->and(TourOptimizationProposal::count())->toBe(0);
});

it('cache la tournée d’une autre organisation (404) et refuse un membre sans droit (403)', function (): void {
    $foreign = TomTomTours::tour(Organization::factory()->create(), [['minutes' => 10], ['minutes' => 10]]);
    ($this->propose)($foreign)->assertNotFound();

    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);
    TomTomPlanning::powerless($this, $this->organization)
        ->postJson("/api/v1/tours/{$tour->id}/optimization-proposals")->assertForbidden();

    Http::assertNothingSent();
});
