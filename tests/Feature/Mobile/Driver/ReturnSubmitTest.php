<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use Illuminate\Support\Carbon;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `tour.return.submit` : le chauffeur déclare la fin du déchargement, avec un
 * motif s'il reste des colis dans le camion. La tournée servie montre son
 * retour ; le stock du dépôt voit revenir un colis une fois confirmé.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()]);
    $this->depot = Depot::findOrFail($this->s->tour->depot_id);
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->submit = fn (array $payload = []): array => DriverLoading::operation('tour.return.submit', $this->s->tour, $payload);
    $this->unload = fn (): array => DriverLoading::operation('tour.package.unload', $this->s->tour, ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    ($this->push)([DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1'])]);
});

it('exige un motif pour finir le déchargement quand des colis restent dans le camion, et les note', function (): void {
    [$noReason] = ($this->push)([($this->submit)()]);
    [$withReason] = ($this->push)([($this->submit)(['reason' => 'Colis gardé pour demain'])]);
    $return = TourReturn::sole();

    expect($noReason['code'])->toBe('invalid')->and($withReason['result'])->toBe('accepted')
        ->and($withReason['data']['return']['submittedAt'])->not->toBeNull()->and($withReason['data']['return']['reconciledAt'])->toBeNull()
        ->and($return->submission_reason)->toBe('Colis gardé pour demain')->and($return->submitted_by)->not->toBeNull()
        ->and($return->submitted_at_device?->utc()->toIso8601String())->toBe('2026-10-31T06:42:00+00:00')
        ->and(AuditLog::where('action', 'tour.return_submitted')->sole()->new_values)->toMatchArray(['leftInTruck' => ['B-1'], 'reason' => 'Colis gardé pour demain'])
        ->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('finit le déchargement sans motif quand le camion est vide, une seule fois', function (): void {
    ($this->push)([($this->unload)()]);

    [$first] = ($this->push)([($this->submit)()]);
    $submittedAt = TourReturn::sole()->submitted_at;
    Carbon::setTestNow(now()->addMinutes(10));
    [$again] = ($this->push)([($this->submit)(['reason' => 'Autre motif'])]);

    expect($first['result'])->toBe('accepted')->and($again['result'])->toBe('accepted')
        ->and($again['data']['return'])->toBe($first['data']['return'])
        ->and(TourReturn::sole()->submitted_at->equalTo($submittedAt))->toBeTrue()->and(TourReturn::sole()->submission_reason)->toBeNull()
        ->and(AuditLog::where('action', 'tour.return_submitted')->sole()->new_values)->toMatchArray(['leftInTruck' => []]);
});

it('n’attend pas en retour un colis livré', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();

    [$result] = ($this->push)([($this->submit)()]);

    expect($result['result'])->toBe('accepted')->and(TourReturn::sole()->submitted_at)->not->toBeNull();
});

it('sert au chauffeur sa tournée avec son retour, et ses colis déchargés', function (): void {
    $get = fn () => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json();
    $data = $get();
    $before = $data['entities'];
    ($this->push)([($this->unload)(), ($this->submit)()]);
    $after = $get()['entities'];

    expect($data['referentials']['settings']['returns'])->toMatchArray(['unloaded' => 'unloaded', 'returned' => 'returned'])
        ->and($data['referentials']['settings']['returns']['conditions'])->toContain(['code' => 'damaged', 'label' => 'Endommagé', 'requiresReason' => true])
        ->and($before['tours'][0]['return'])->toBeNull()
        ->and($after['tours'][0]['return']['submittedAt'])->not->toBeNull()->and($after['tours'][0]['return']['reconciledAt'])->toBeNull()
        ->and(collect($after['tourPackages'])->firstWhere('package.barcode', 'B-1')['preparation'])->toBe('unloaded');
});

it('rend au stock du dépôt un colis déchargé une fois confirmé, par le flux des changements', function (): void {
    $shelf = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01']);
    ($this->s->line)('B-1')->package->update(['current_stock_location_id' => $shelf->id]);
    $get = fn (string $url) => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->getJson('/api/v1/mobile/'.$url)->assertOk()->json();
    Carbon::setTestNow(now()->addMinute()); // au-delà du recouvrement du curseur (5 s)
    [$packages, $after, $cursor] = [[], null, null];
    do { // Le téléchargement initial est paginé (réceptions, puis colis).
        $page = $get("sync/bootstrap?scope=depot:{$this->depot->id}".($after === null ? '' : '&after='.urlencode($after)));
        [$packages, $after, $cursor] = [[...$packages, ...($page['entities']['packages'] ?? [])], $page['next'], $cursor ?? $page['cursor']];
    } while (! $page['complete']);
    expect(collect($packages)->pluck('barcode')->all())->not->toContain('B-1');
    Carbon::setTestNow(now()->addMinutes(5));

    ($this->push)([($this->unload)()]);
    $unloaded = $get("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor));
    ($this->s->line)('B-1')->forceFill(['status' => 'returned'])->save();
    $changes = $get("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor));

    expect(collect($unloaded['upserts']['packages'])->pluck('barcode')->all())->not->toContain('B-1')
        ->and(collect($changes['upserts']['packages'])->pluck('barcode')->all())->toContain('B-1')
        ->and(collect($changes['tombstones'])->pluck('id')->all())->not->toContain(($this->s->line)('B-1')->package_id);
});

it('accepte la fin du déchargement d’une tournée mise en cours sans heure de départ, pas celle d’une tournée non partie', function (): void {
    $this->s->tour->update(['actual_start_at' => null]);
    [$started] = ($this->push)([DriverLoading::operation('tour.return.submit', $this->s->tour, ['reason' => 'Mise en cours au back-office'])]);

    $this->s->other->update(['driver_id' => $this->s->tour->driver_id, 'status' => TourStatus::CONFIRMED, 'actual_start_at' => null]);
    [$notYet] = ($this->push)([DriverLoading::operation('tour.return.submit', $this->s->other, ['reason' => 'Pas encore parti'])]);

    expect($started['result'])->toBe('accepted')->and($notYet['code'])->toBe('invalid');
});
