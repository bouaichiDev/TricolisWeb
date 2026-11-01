<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Carbon;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Les tournées du dépôt dans le flux : de la veille au surlendemain, à
 * préparer ; chaque tournée porte la liste complète des colis de ses services
 * actifs — jamais toute la commande.
 */
beforeEach(function (): void {
    $this->seed();
    $org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($org);
    $other = Depot::factory()->forAgency($this->depot->agency)->create();
    $customer = Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea', 'name' => 'IKEA']);
    Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2', 'B-3', 'B-4']);
    Receptions::reception($customer, $other, '99999', ['F-1']);
    $this->p = fn (string $code): Package => Package::where('barcode', $code)->sole();
    $order = ($this->p)('B-1')->order;
    ($this->p)('B-1')->update(['current_stock_location_id' => StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01'])->id]);

    $this->today = MobileTours::tour($this->depot, 'T-JOUR');
    MobileTours::plan($this->today, $order, [($this->p)('B-1'), ($this->p)('B-2')], 1);
    MobileTours::plan($this->today, $order, [($this->p)('B-3')], 2, active: false);
    $this->tomorrow = MobileTours::tour($this->depot, 'T-DEMAIN', ['tour_date' => now()->addDay()->toDateString()]);
    MobileTours::plan($this->tomorrow, $order, [($this->p)('B-1')]);
    MobileTours::plan(MobileTours::tour($this->depot, 'T-LOIN', ['tour_date' => now()->addDays(5)->toDateString()]), $order, [($this->p)('B-4')]);
    MobileTours::plan(MobileTours::tour($this->depot, 'T-ANNULEE', ['status' => TourStatus::CANCELLED]), $order, [($this->p)('B-4')]);
    MobileTours::plan(MobileTours::tour($other, 'T-AUTRE'), ($this->p)('F-1')->order, [($this->p)('F-1')]);

    $this->get = fn (string $url) => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->getJson('/api/v1/mobile/'.$url);
});

it('télécharge les tournées à préparer du seul dépôt, avec les colis de leurs services actifs', function (): void {
    $entities = ($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->assertOk()->json('entities');
    $lines = collect($entities['tourPackages'])->groupBy('tourId');

    expect(collect($entities['tours'])->pluck('number')->sort()->values()->all())->toBe(['T-DEMAIN', 'T-JOUR'])
        ->and($lines[$this->today->id]->pluck('package.barcode')->sort()->values()->all())->toBe(['B-1', 'B-2'])
        ->and($lines[$this->today->id]->firstWhere('package.barcode', 'B-1'))->toMatchArray([
            'locationCode' => 'A-01', 'preparation' => 'pending', 'alsoOn' => ['T-DEMAIN'],
        ])
        ->and($lines[$this->today->id]->firstWhere('package.barcode', 'B-1')['stop']['sequence'])->toBe(1)
        ->and($lines[$this->today->id]->firstWhere('package.barcode', 'B-1')['order']['customer'])->toBe(['code' => 'ikea', 'name' => 'IKEA']);
});

it('sert à chaque changement la liste complète des tournées, préparation comprise', function (): void {
    $cursor = ($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->json('cursor');
    Carbon::setTestNow(now()->addMinutes(5));
    OrderServicePackage::where('package_id', ($this->p)('B-2')->id)->update(['status' => 'prepared']);

    $changes = ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor))->assertOk()->json();

    expect(collect($changes['upserts']['tours'])->pluck('number')->sort()->values()->all())->toBe(['T-DEMAIN', 'T-JOUR'])
        ->and(collect($changes['upserts']['tourPackages'])->firstWhere('package.barcode', 'B-2')['preparation'])->toBe('prepared')
        ->and(collect($changes['upserts']['tourPackages'])->pluck('package.barcode')->all())->not->toContain('F-1')
        ->and(collect($changes['upserts']['packages'])->pluck('barcode')->all())->not->toContain('F-1');
});

it('sert au référentiel les états de préparation', function (): void {
    $statuses = collect(($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->json('referentials.statuses'))->where('source', 'order_service_package');

    expect($statuses->pluck('code')->sort()->values()->all())->toBe(['damaged', 'delivered', 'loaded', 'missing', 'not_delivered', 'pending', 'prepared', 'refused', 'returned', 'unloaded'])
        ->and($statuses->where('requiresReason', true)->pluck('code')->sort()->values()->all())->toBe(['damaged', 'missing', 'not_delivered', 'refused'])
        ->and(($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->json('referentials.settings.preparation'))->toBe(['pending' => 'pending', 'ready' => 'prepared']);
});

it('ne sert pas les tournées à qui ne peut pas les préparer', function (): void {
    $role = Role::where('organization_id', authOrganization()->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)
        ->where('permission_id', Permission::where('code', 'tours.prepare')->value('id'))->delete();

    $entities = ($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->assertOk()->json('entities');

    expect($entities['tours'])->toBe([])->and($entities['tourPackages'])->toBe([]);
});

it('ne montre pas sur une ligne l’emplacement d’un autre dépôt', function (): void {
    ($this->p)('B-2')->update(['current_stock_location_id' => StockLocation::factory()->forDepot(Depot::whereKeyNot($this->depot->id)->firstOrFail())->create(['location_code' => 'Z-99'])->id]);

    $lines = collect(($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->json('entities.tourPackages'));

    expect($lines->firstWhere('package.barcode', 'B-2')['locationCode'])->toBeNull();
});

it('vide les tournées de l’appareil quand le droit de préparer est retiré', function (): void {
    $role = Role::where('organization_id', authOrganization()->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)
        ->where('permission_id', Permission::where('code', 'tours.prepare')->value('id'))->delete();
    $cursor = ($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->json('cursor');

    $changes = ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor))->assertOk()->json('upserts');

    expect($changes['tours'])->toBe([])->and($changes['tourPackages'])->toBe([]);
});
