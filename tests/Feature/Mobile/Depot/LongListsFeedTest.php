<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Actions\LoadServicePackage;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Services\TruckLines;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Tests\Support\Mobile\SyncChain;
use Tests\Support\MobileTours;

/**
 * Les longues listes d'identifiants se lisent par paquets (`mobile.sync.id_chunk`) : au-delà de quelques milliers, MySQL
 * parcourt la table en comparant chaque ligne à toute la liste. Le découpage ne change rien à ce qui est servi : avec un
 * paquet de deux, et sur des listes qui le dépassent, les mêmes réponses, dans l'ordre près.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $c = $this->c;
    $order = $c->line('C-1')->package->order;
    $shelf = StockLocation::factory()->forDepot($c->depot)->create(['location_code' => 'A-01']);
    foreach (range(1, 5) as $i) {
        Package::factory()->create(['order_id' => $order->id, 'barcode' => "S-{$i}", 'current_stock_location_id' => $shelf->id]);
    }
    // La même commande sur une seconde tournée : `alsoOn` doit rester juste.
    MobileTours::plan(MobileTours::tour($c->depot, 'T-BIS'), $order, Package::whereIn('barcode', ['S-1', 'S-2', 'S-3'])->get()->all());
    MobileTours::plan(MobileTours::tour($c->depot, 'T-TER'), $order, Package::whereIn('barcode', ['S-1', 'S-2'])->get()->all());
    // Un retour ouvert, et une tournée partie sans retour dont un colis est encore dans le camion.
    $c->push('depot', [$c->prepare('C-1'), $c->prepare('C-2')]);
    $c->push('driver', [$c->load('C-1'), $c->load('C-2'), $c->depart(), $c->unload('C-1')]);
    $this->depotFeed = function () use ($c): array {
        $bootstrap = [];
        $after = null;
        do {
            $page = $c->pull('depot', 'bootstrap', ['scope' => "depot:{$c->depot->id}", ...($after === null ? [] : ['after' => $after])])->assertOk()->json();
            foreach ($page['entities'] as $type => $rows) {
                $bootstrap[$type] = [...($bootstrap[$type] ?? []), ...$rows];
            }
            $after = $page['complete'] ? null : $page['next'];
        } while ($after !== null);
        $changes = $c->pull('depot', 'changes', ['scope' => "depot:{$c->depot->id}", 'since' => SyncCursor::encode(CarbonImmutable::now()->subHour())])->assertOk()->json();

        return collect(['bootstrap' => $bootstrap, 'upserts' => $changes['upserts'], 'tombstones' => ['all' => $changes['tombstones']]])
            ->map(static fn (array $groups) => collect($groups)->map(static fn (array $rows) => collect($rows)->sortBy(static fn (array $row): string => json_encode($row))->values()->all())->all())->all();
    };
});

it('sert les mêmes lignes quel que soit le découpage des longues listes', function (): void {
    config(['mobile.sync.id_chunk' => 1000]);
    $whole = ($this->depotFeed)();

    config(['mobile.sync.id_chunk' => 2]);
    $chunked = ($this->depotFeed)();

    expect($chunked)->toEqual($whole)
        ->and(collect($whole['bootstrap']['tourPackages'])->where('package.barcode', 'S-1')->first()['alsoOn'])->not->toBe([])
        ->and(collect($whole['bootstrap']['tourReturns'])->pluck('tourNumber')->all())->toContain('T-CHAINE')
        ->and(collect($whole['bootstrap']['packages'])->pluck('barcode')->all())->toContain('S-1', 'S-5');
});

it('dit encore la dernière tournée de chargement de chaque ligne, par paquets', function (): void {
    $c = $this->c;
    config(['mobile.sync.id_chunk' => 1]);
    $line = $c->line('C-2');
    AuditLog::where('action', 'order_service_package.loaded')->where('entity_id', $line->id)->sole()->replicate()
        ->fill(['new_values' => ['status' => 'loaded', 'tourId' => 'AUTRE'], 'created_at' => now()->addMinute()])->save();

    $on = TruckLines::loadedOn([$c->line('C-1')->id, $line->id]);

    expect($on[$c->line('C-1')->id])->toBe($c->tour->id)->and($on[$line->id])->toBe('AUTRE');
});

it('écarte les lignes livrées d’une tournée partie sans retour, sans les relire une à une', function (): void {
    $c = $this->c;
    $c->tour->update(['status' => TourStatus::COMPLETED]);
    OrderServicePackage::query()->where('package_id', $c->line('C-1')->package_id)->update(['status' => 'delivered']);
    OrderServicePackage::query()->where('package_id', $c->line('C-2')->package_id)->update(['status' => 'delivered']);
    TourReturn::query()->delete();

    $page = $c->pull('depot', 'changes', ['scope' => "depot:{$c->depot->id}", 'since' => SyncCursor::encode(CarbonImmutable::now()->subHour())])->assertOk()->json();

    expect($page['upserts']['tourReturns'])->toBe([]);
});

it('cherche le dernier chargement d’une ligne par l’index (type, entité), à chaque livraison', function (): void {
    $c = $this->c;
    DB::enableQueryLog();

    expect(LoadServicePackage::loadedOn($c->line('C-1')))->toBe($c->tour->id);

    $lookup = collect(DB::getQueryLog())->pluck('query')->first(static fn (string $sql): bool => str_contains($sql, 'audit_logs'));
    expect($lookup)->toContain('`entity_type` = ?')->toContain('`entity_id` = ?');
});

it('répond à une opération sans relire tous les chargements : la ligne visée suffit', function (): void {
    $c = $this->c;
    DB::enableQueryLog();

    [$unload] = $c->push('driver', [$c->unload('C-2')]);

    $scans = collect(DB::getQueryLog())->pluck('query')->filter(static fn (string $sql): bool => str_contains($sql, 'select distinct `entity_id` from `audit_logs`'));
    expect($unload['result'])->toBe('accepted')->and($scans)->toHaveCount(0);
});
