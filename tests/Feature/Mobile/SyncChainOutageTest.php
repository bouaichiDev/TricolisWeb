<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\DepotUser;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use Carbon\CarbonImmutable;
use Database\Seeders\RoleSeeder;
use Tests\Support\Mobile\SyncChain;
use Tests\Support\MobileTours;

/**
 * Pendant la coupure, le serveur a continué de vivre : tournée réaffectée ou annulée, droit retiré, colis supprimé.
 * Les opérations en attente arrivent ensuite : refusées sans rien écrire, jamais appliquées à l'aveugle.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->removePermission = fn (string $code) => RolePermission::where('role_id', Role::where('organization_id', $this->c->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->value('id'))
        ->where('permission_id', Permission::where('code', $code)->value('id'))->delete();
});

it('ne trouve plus une tournée réaffectée ou annulée pendant la coupure, et n’écrit rien', function (string $case): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1'), $c->prepare('C-2')]);
    $c->push('driver', [$c->load('C-1'), $c->depart(true, 'Partie sans tout'), $c->arrive()]);
    $queued = [$c->load('C-2'), $c->deliver('C-1'), $c->proof()];
    $audits = AuditLog::count();
    match ($case) {
        'réaffectée' => $c->tour->update(['driver_id' => Driver::factory()->forOrganization($c->org)->create()->id]),
        'annulée' => $c->tour->update(['status' => TourStatus::CANCELLED]),
    };

    $results = $c->push('driver', $queued);

    expect(array_column($results, 'code'))->toBe(['not_found', 'not_found', 'not_found'])
        ->and($c->line('C-2')->status)->toBe('prepared')->and($c->line('C-1')->status)->toBe('loaded')
        // Une seule trace de plus : la preuve et la livraison refusées, gardées à l'audit ; aucun état métier.
        ->and(AuditLog::where('action', '!=', 'mobile_operation.rejected')->count())->toBe($audits);
})->with(['réaffectée', 'annulée']);

it('rejette définitivement l’opération dont le droit a été retiré en route, puis ne l’applique pas au rejeu', function (): void {
    $c = $this->c;
    [$first] = $c->push('depot', [$c->prepare('C-1')]);
    ($this->removePermission)('tours.prepare');
    $queued = $c->prepare('C-2');

    [$refused] = $c->push('depot', [$queued]);
    [$again] = $c->push('depot', [$queued]);

    expect($first['result'])->toBe('accepted')
        ->and($refused)->toMatchArray(['result' => 'rejected', 'code' => 'forbidden'])
        ->and($again)->toEqual($refused)->and($c->line('C-2')->status)->toBe('pending');
});

it('garde la file quand l’accès entier est retiré : 403 explicite, rien au journal', function (): void {
    $c = $this->c;
    $journal = MobileOperation::count();
    ($this->removePermission)('mobile.depot.access');
    app('auth')->forgetGuards();

    $this->withHeaders($c->headers['depot'])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [$c->prepare('C-1')]])
        ->assertForbidden()->assertJsonPath('code', 'access_revoked');

    expect(MobileOperation::count())->toBe($journal)->and($c->line('C-1')->status)->toBe('pending');
});

it('ne touche plus un dépôt retiré au compte : not_found sur l’opération, scope_revoked sur la lecture', function (): void {
    $c = $this->c;
    DepotUser::query()->delete();

    [$result] = $c->push('depot', [$c->prepare('C-1')]);

    expect($result['code'])->toBe('not_found')->and($c->line('C-1')->status)->toBe('pending');
    $c->pull('depot', 'bootstrap', ['scope' => "depot:{$c->depot->id}"])->assertForbidden()->assertJsonPath('code', 'scope_revoked');
});

it('rejette les opérations d’un colis supprimé au serveur, et le dit à l’appareil', function (): void {
    $c = $this->c;
    $since = SyncCursor::encode(CarbonImmutable::now()->subMinute());
    $shelf = StockLocation::factory()->forDepot($c->depot)->create(['location_code' => 'A-01']);
    $order = $c->line('C-1')->package->order;
    $planned = Package::factory()->create(['order_id' => $order->id, 'barcode' => 'P-1']);
    MobileTours::plan($c->tour, $order, [$planned], 2);
    $c->push('depot', [$c->prepare('P-1')]);
    $queuedLoad = $c->load('P-1');
    $queuedStore = $c->operation('package.store', ['depotId' => $c->depot->id, 'packageBarcode' => 'P-1', 'locationCode' => 'A-01', 'locationBarcode' => 'A-01', 'expectedLocationId' => null]);

    $planned->delete();
    [$load] = $c->push('driver', [$queuedLoad]);
    [$store] = $c->push('depot', [$queuedStore]);

    expect($load['code'])->toBe('not_found')->and($store['code'])->toBe('not_found')
        ->and(StockLocation::whereKey($shelf->id)->exists())->toBeTrue();

    // La tournée, instantané, ne le porte plus : l'empreinte change et la liste arrive sans lui.
    $changes = $c->pull('depot', 'changes', ['scope' => "depot:{$c->depot->id}", 'since' => $since])->assertOk()->json();
    expect(collect($changes['upserts']['tourPackages'])->pluck('package.barcode')->all())->not->toContain('P-1');
});

it('rejette les opérations d’un arrêt annulé pendant la coupure, sans rien écrire', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1')]);
    $c->push('driver', [$c->load('C-1'), $c->depart(true, 'Partie sans tout')]);
    $c->stop->update(['status' => TourStopStatus::CANCELLED]);

    [$arrive, $deliver] = $c->push('driver', [$c->arrive(), $c->deliver('C-1')]);

    expect($arrive['result'])->not->toBe('accepted')->and($deliver['result'])->toBe('rejected')->and($c->line('C-1')->status)->toBe('loaded');
});
