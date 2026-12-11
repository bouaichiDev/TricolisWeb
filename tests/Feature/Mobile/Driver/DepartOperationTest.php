<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourResourceSnapshot;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `tour.depart` : le chauffeur valide son chargement et part. Un chargement
 * incomplet exige un départ partiel explicite, avec motif ; l'heure de départ
 * est celle de l'appareil.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    ($this->s->line)('B-1')->update(['status' => 'loaded']);
    $this->depart = fn (array $payload): array => DriverLoading::operation('tour.depart', $this->s->tour, $payload);
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('refuse un départ déclaré partiel sans motif', function (): void {
    [$result] = ($this->push)([($this->depart)(['partial' => true])]);

    expect($result['code'])->toBe('invalid')->and($this->s->tour->fresh()->status)->toBe(TourStatus::PLANNED);
});

it('enregistre un départ réel même incomplet sans l’avoir su, et le signale', function (): void {
    [$result] = ($this->push)([($this->depart)(['partial' => false])]);

    expect($result['result'])->toBe('accepted')->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS)
        ->and(AuditLog::where('action', 'tour.departed')->sole()->new_values)->toMatchArray(['partial' => true, 'undeclared' => true, 'notLoaded' => 1, 'notLoadedPackages' => ['B-2']]);
});

it('prend l’heure du serveur quand l’horloge de l’appareil est invraisemblable', function (): void {
    $operation = [...($this->depart)(['partial' => true, 'reason' => 'B-2 absent']), 'occurredAtDevice' => '2099-01-01T08:00:00+00:00'];

    ($this->push)([$operation]);

    expect($this->s->tour->fresh()->actual_start_at->between(now()->subMinute(), now()->addMinute()))->toBeTrue();
});

it('ne fait pas partir une tournée annulée entre-temps', function (): void {
    $this->s->tour->update(['status' => TourStatus::CANCELLED]);

    [$result] = ($this->push)([($this->depart)(['partial' => true, 'reason' => 'x'])]);

    expect($result['code'])->toBe('not_found')->and($this->s->tour->fresh()->status)->toBe(TourStatus::CANCELLED);
});

it('rejoue le même départ sans rien réécrire', function (): void {
    $operation = ($this->depart)(['partial' => true, 'reason' => 'B-2 absent']);

    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([$operation]);

    expect($again)->toEqual($first)->and(AuditLog::where('action', 'tour.departed')->count())->toBe(1);
});

it('part partiellement avec un motif, à l’heure de l’appareil, une seule fois', function (): void {
    $operation = ($this->depart)(['partial' => true, 'reason' => 'B-2 pas prêt, livré demain']);

    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([($this->depart)(['partial' => true, 'reason' => 'autre'])]);
    $tour = $this->s->tour->fresh();

    expect($first['result'])->toBe('accepted')->and($again['result'])->toBe('accepted')
        ->and($first['data']['actualStartAt'])->toBe('2026-10-31T06:42:00+00:00')
        ->and($tour->status)->toBe(TourStatus::IN_PROGRESS)
        ->and($tour->actual_start_at->toIso8601String())->toBe('2026-10-31T06:42:00+00:00')
        ->and(AuditLog::where('action', 'tour.departed')->sole()->new_values)->toMatchArray(['partial' => true, 'reason' => 'B-2 pas prêt, livré demain', 'notLoaded' => 1]);
});

it('part sans motif quand tout est chargé', function (): void {
    ($this->s->line)('B-2')->update(['status' => 'loaded']);

    [$result] = ($this->push)([($this->depart)(['partial' => false])]);

    expect($result['result'])->toBe('accepted')->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);
});

it('suit le cycle de vie des tournées du référentiel : une tournée confirmée non planifiée ne part pas', function (): void {
    $this->s->tour->update(['status' => TourStatus::CONFIRMED]);

    [$result] = ($this->push)([($this->depart)(['partial' => true, 'reason' => 'x'])]);

    expect($result['code'])->toBe('invalid')->and($this->s->tour->fresh()->status)->toBe(TourStatus::CONFIRMED);
});

it('fige chauffeur et véhicule au premier départ, à l’heure de l’appareil, sans doublon au renvoi', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->s->org)->create();
    $this->s->tour->update(['vehicle_id' => $vehicle->id]);
    $operation = ($this->depart)(['partial' => true, 'reason' => 'B-2 absent']);

    ($this->push)([$operation]);
    [$again] = ($this->push)([($this->depart)(['partial' => true, 'reason' => 'renvoi'])]);

    $rows = TourResourceSnapshot::where('tour_id', $this->s->tour->id)->get();
    expect($again['result'])->toBe('accepted')->and($rows)->toHaveCount(2)
        ->and($rows->pluck('role', 'resource_id')->all())->toEqual([$this->s->driver->id => 'driver', $vehicle->id => 'vehicle'])
        ->and($rows->first()->captured_at->toIso8601String())->toBe('2026-10-31T06:42:00+00:00');
});
