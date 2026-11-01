<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Carbon;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `depot.return.close` : le dépôt clôt le retour d'une tournée une fois le
 * déchargement fini ; colis non retrouvés (motif exigé), écarts d'état et
 * colis confirmés sans scan du chauffeur sont audités. L'instantané du dépôt
 * sert les retours ouverts, et les retire une fois clos.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()]);
    $this->headers = ['driver' => MobileUsers::headers($this, 'chauffeur@depot.test'), 'depot' => MobileUsers::headers($this, 'agent@depot.test')];
    $this->as = function (string $who, array $operations): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    };
    $this->op = fn (string $type, array $payload = []): array => DriverLoading::operation($type, $this->s->tour, $payload);
    $this->close = fn (array $payload = []): array => ($this->op)('depot.return.close', $payload);
    $this->depotFeed = function (): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers['depot'])->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->s->tour->depot_id}")->assertOk()->json('entities');
    };
    ($this->as)('driver', [($this->op)('tour.package.load', ['packageBarcode' => 'B-1'])]);
});

it('exige un motif pour clore avec un colis non retrouvé, et le note sans toucher à son état', function (): void {
    ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Oublié au fond'])]);

    [$noReason] = ($this->as)('depot', [($this->close)()]);
    [$closed] = ($this->as)('depot', [($this->close)(['reason' => 'Colis introuvable, enquête'])]);
    $return = TourReturn::sole();

    expect($noReason['code'])->toBe('invalid')->and($closed['result'])->toBe('accepted')
        ->and($closed['data']['reconciledAt'])->not->toBeNull()
        ->and($return->reconciled_at)->not->toBeNull()->and($return->reconciled_by)->not->toBeNull()
        ->and($return->reconciliation_reason)->toBe('Colis introuvable, enquête')
        ->and(AuditLog::where('action', 'tour.return_reconciled')->sole()->new_values)
        ->toMatchArray(['missing' => ['B-1'], 'conditionMismatch' => [], 'notScannedByDriver' => [], 'reason' => 'Colis introuvable, enquête'])
        ->and(($this->s->line)('B-1')->status)->toBe('loaded')->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);
});

it('ne clôt pas avant la fin du déchargement d’une tournée encore en cours', function (): void {
    ($this->as)('driver', [($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    ($this->as)('depot', [($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);

    [$early] = ($this->as)('depot', [($this->close)()]);
    $this->s->tour->update(['status' => TourStatus::COMPLETED]);
    [$completed] = ($this->as)('depot', [($this->close)()]);

    expect($early['code'])->toBe('invalid')->and($early['message'])->toContain('pas terminé son déchargement')
        ->and($completed['result'])->toBe('accepted');
});

it('audite les écarts : état différent, colis confirmé sans scan du chauffeur', function (): void {
    ($this->s->line)('B-2')->forceFill(['status' => 'prepared'])->save();
    ($this->as)('driver', [($this->op)('tour.package.load', ['packageBarcode' => 'B-2']), ($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    ($this->as)('depot', [
        ($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'damaged', 'reason' => 'Coin enfoncé']),
        ($this->op)('depot.return.confirm', ['packageBarcode' => 'B-2', 'condition' => 'ok']),
    ]);
    ($this->as)('driver', [($this->op)('tour.return.submit')]);

    [$closed] = ($this->as)('depot', [($this->close)()]);

    expect($closed['result'])->toBe('accepted')
        ->and(AuditLog::where('action', 'tour.return_reconciled')->sole()->new_values)
        ->toMatchArray(['missing' => [], 'conditionMismatch' => ['B-1'], 'notScannedByDriver' => ['B-2'], 'reason' => null]);
});

it('ne clôt qu’une fois, même rejoué', function (): void {
    ($this->as)('driver', [($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok']), ($this->op)('tour.return.submit')]);
    ($this->as)('depot', [($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    $operation = ($this->close)();

    [$first] = ($this->as)('depot', [$operation]);
    $at = TourReturn::sole()->reconciled_at;
    Carbon::setTestNow(now()->addMinutes(10));
    [$replay] = ($this->as)('depot', [$operation]);
    [$again] = ($this->as)('depot', [($this->close)(['reason' => 'Autre'])]);

    expect($first['result'])->toBe('accepted')->and($replay)->toEqual($first)->and($again['result'])->toBe('accepted')
        ->and(TourReturn::sole()->reconciled_at->equalTo($at))->toBeTrue()->and(TourReturn::sole()->reconciliation_reason)->toBeNull()
        ->and(AuditLog::where('action', 'tour.return_reconciled')->count())->toBe(1);
});

it('sert au dépôt les retours ouverts, les retire une fois clos, et le chauffeur voit la clôture', function (): void {
    ($this->as)('driver', [($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok']), ($this->op)('tour.return.submit')]);
    $open = ($this->depotFeed)()['tourReturns'];
    ($this->as)('depot', [($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']), ($this->close)()]);
    $after = ($this->depotFeed)()['tourReturns'];
    app('auth')->forgetGuards();
    $driverTour = $this->withHeaders($this->headers['driver'])->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json('entities.tours.0');

    expect(collect($open)->pluck('tourNumber')->all())->toBe(['T-MOI'])
        ->and($open[0])->toMatchArray(['id' => $this->s->tour->id, 'reconciledAt' => null])->and($open[0]['submittedAt'])->not->toBeNull()
        ->and($open[0]['lines'])->toHaveCount(1)
        ->and($open[0]['lines'][0])->toMatchArray(['barcode' => 'B-1', 'status' => 'unloaded', 'unloadCondition' => 'ok', 'confirmedAt' => null])
        ->and($open[0]['lines'][0]['customer']['code'])->toBe('ikea')
        ->and($after)->toBe([])->and($driverTour['return']['reconciledAt'])->not->toBeNull();
});

it('sert au dépôt une tournée partie avec des colis à revenir, rien sans le droit', function (): void {
    $out = ($this->depotFeed)()['tourReturns'];
    $role = Role::where('organization_id', $this->s->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'tours.receive_returns')->value('id'))->delete();

    expect(collect($out)->pluck('tourNumber')->all())->toBe(['T-MOI'])->and($out[0]['submittedAt'])->toBeNull()
        ->and($out[0]['lines'][0])->toMatchArray(['barcode' => 'B-1', 'status' => 'loaded'])
        ->and(($this->depotFeed)()['tourReturns'])->toBe([]);
});

it('rend au dépôt un retour clos dont un colis confirmé a été rechargé : ni déjà confirmé ni oublié', function (): void {
    ($this->as)('driver', [($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    ($this->as)('depot', [($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Le reste est encore dans le camion'])]);
    ($this->as)('depot', [($this->close)(['reason' => 'Colis non retrouvés'])]);

    ($this->s->line)('B-1')->update(['status' => 'prepared']);
    ($this->as)('driver', [($this->op)('tour.package.load', ['packageBarcode' => 'B-1'])]);
    $line = collect(collect(($this->depotFeed)()['tourReturns'])->firstWhere('id', $this->s->tour->id)['lines'])->firstWhere('barcode', 'B-1');

    expect($line)->toMatchArray(['status' => 'loaded', 'missing' => true, 'confirmedAt' => null, 'confirmCondition' => null, 'unloadCondition' => null]);
});
