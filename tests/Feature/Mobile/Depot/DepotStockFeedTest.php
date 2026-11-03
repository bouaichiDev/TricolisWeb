<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Types\Models\TypeItem;
use Illuminate\Support\Carbon;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Le stock d'un dépôt dans le flux : les colis reçus (tant que leur réception
 * est dans la fenêtre) ou rangés à un de ses emplacements, et ses emplacements
 * actifs. Rien d'un autre dépôt.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $this->other = Depot::factory()->forAgency($this->depot->agency)->create();
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea', 'name' => 'IKEA']);

    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $foreign = Receptions::reception($customer, $this->other, '99999', ['F-1']);
    $this->shelf = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01', 'barcode' => 'LOC-A01', 'zone_code' => 'A']);
    $this->spare = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-02']);
    StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'X-99', 'status' => 'inactive']);
    $remote = StockLocation::factory()->forDepot($this->other)->create(['location_code' => 'Z-01']);

    $this->b1 = Package::where('barcode', 'B-1')->first();
    ReceptionPackage::where('package_id', $this->b1->id)->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);
    $line = OrderLine::factory()->create(['order_id' => $this->b1->order_id, 'name' => 'Armoire PAX', 'article_code' => 'PAX-1', 'quantity' => 2]);
    PackageOrderLine::create(['package_id' => $this->b1->id, 'order_line_id' => $line->id, 'quantity' => 1]);
    $this->b1->update([
        'package_type_id' => TypeItem::factory()->create(['organization_id' => $this->org->id, 'name' => 'Carton'])->id,
        'grouping_type_id' => TypeItem::factory()->create(['organization_id' => $this->org->id, 'name' => 'Palette'])->id,
    ]);
    $this->stored = Package::factory()->create(['order_id' => $this->b1->order_id, 'barcode' => 'S-1', 'current_stock_location_id' => $this->shelf->id]);
    $f1 = Package::where('barcode', 'F-1')->first();
    ReceptionPackage::where('package_id', $f1->id)->update(['presence' => 'received']);
    $f1->update(['current_stock_location_id' => $remote->id]);

    $this->get = fn (string $url) => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->getJson('/api/v1/mobile/'.$url);
    $this->bootstrap = function (): array {
        $entities = [];
        $after = null;
        do {
            $page = ($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}".($after === null ? '' : '&after='.urlencode($after)))->assertOk()->json();
            $entities = array_merge_recursive($entities, $page['entities']);
            $after = $page['next'];
            $cursor ??= $page['cursor'];
        } while (! $page['complete']);

        return [$entities, $cursor];
    };
});

it('télécharge les colis reçus ou rangés au dépôt, et ses seuls emplacements actifs', function (): void {
    [$entities] = ($this->bootstrap)();
    $packages = collect($entities['packages'])->keyBy('barcode');

    expect($packages->keys()->sort()->values()->all())->toBe(['B-1', 'S-1'])
        ->and(collect($entities['stockLocations'])->pluck('code')->sort()->values()->all())->toBe(['A-01', 'A-02'])
        ->and($packages['B-1']['reception'])->toBe(['id' => $this->reception->id, 'displayNumber' => 'IKEA-45879'])
        ->and($packages['B-1']['order']['customer'])->toBe(['code' => 'ikea', 'name' => 'IKEA'])
        ->and($packages['B-1']['content'])->toBe([['name' => 'Armoire PAX', 'articleCode' => 'PAX-1', 'quantity' => 1]])
        ->and($packages['B-1'])->toMatchArray(['packageType' => 'Carton', 'groupingType' => 'Palette'])
        ->and($packages['B-1']['locationId'])->toBeNull()
        ->and($packages['S-1']['locationCode'])->toBe('A-01')
        ->and(collect($entities['stockLocations'])->firstWhere('code', 'A-01'))->toMatchArray(['barcode' => 'LOC-A01', 'zone' => 'A']);
});

it('pagine les colis après les réceptions', function (): void {
    config(['mobile.sync.page_size' => 1]);

    [$entities] = ($this->bootstrap)();

    expect(collect($entities['packages'])->pluck('barcode')->sort()->values()->all())->toBe(['B-1', 'S-1'])
        ->and(collect($entities['receptions'])->pluck('id')->all())->toBe([$this->reception->id]);
});

it('rend un colis reçu ou déplacé depuis le curseur, et les emplacements à chaque fois', function (): void {
    Carbon::setTestNow(now()->addMinutes(3)); // au-delà du recouvrement du curseur (120 s)
    [, $cursor] = ($this->bootstrap)();
    Carbon::setTestNow(now()->addMinutes(5));

    ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', 'B-2'))->first()->update(['presence' => 'received', 'status' => 'checked']);
    $this->stored->update(['current_stock_location_id' => $this->spare->id]);

    $changes = ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor))->assertOk()->json();
    $packages = collect($changes['upserts']['packages'])->keyBy('barcode');

    expect($packages->keys()->sort()->values()->all())->toBe(['B-2', 'S-1'])
        ->and($packages['S-1']['locationCode'])->toBe('A-02')
        ->and(collect($changes['upserts']['stockLocations'])->pluck('code')->sort()->values()->all())->toBe(['A-01', 'A-02'])
        ->and(collect($changes['upserts']['packages'])->pluck('barcode')->all())->not->toContain('F-1')
        ->and(collect($changes['upserts']['stockLocations'])->pluck('code')->all())->not->toContain('Z-01');
});

it('retire un colis reçu non rangé quand sa réception sort de la fenêtre', function (): void {
    $this->reception->forceFill(['status' => 'closed', 'closed_at' => now()->subDays(6)])->save();
    [$entities, $cursor] = ($this->bootstrap)();
    expect(collect($entities['packages'])->pluck('barcode'))->toContain('B-1');

    Carbon::setTestNow(now()->addDays(2));
    $changes = ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor))->assertOk()->json();

    // D'autres colis jamais servis peuvent recevoir une tombstone (touchés dans le recouvrement) : l'appareil l'ignore.
    expect($changes['tombstones'])->toContain(['type' => 'package', 'id' => $this->b1->id])
        ->and(collect($changes['tombstones'])->pluck('id')->all())->not->toContain($this->stored->id)
        ->and(collect($changes['upserts']['packages'])->pluck('barcode')->all())->not->toContain('B-1');
});

it('retire un colis reçu puis constaté manquant, sans attendre la sortie de fenêtre', function (): void {
    Carbon::setTestNow(now()->addMinute());
    [$entities, $cursor] = ($this->bootstrap)();
    expect(collect($entities['packages'])->pluck('barcode'))->toContain('B-1');

    Carbon::setTestNow(now()->addMinutes(5));
    ReceptionPackage::where('package_id', $this->b1->id)->first()->update(['presence' => 'missing', 'condition' => 'unknown']);
    $changes = ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor))->assertOk()->json();

    expect($changes['tombstones'])->toContain(['type' => 'package', 'id' => $this->b1->id])
        ->and(collect($changes['tombstones'])->pluck('id')->all())->not->toContain($this->stored->id);
});

it('sort du stock du dépôt un colis chargé dans un camion', function (): void {
    Carbon::setTestNow(now()->addMinute());
    [, $cursor] = ($this->bootstrap)();
    Carbon::setTestNow(now()->addMinutes(5));
    // Chargé sur une tournée active : dans le camion, plus au dépôt.
    $tour = MobileTours::tour($this->depot, 'T-JOUR');
    MobileTours::plan($tour, $this->stored->order, [$this->stored]);
    OrderServicePackage::where('package_id', $this->stored->id)->update(['status' => 'loaded']);

    $changes = ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor))->assertOk()->json();
    [$entities] = ($this->bootstrap)();

    expect($changes['tombstones'])->toContain(['type' => 'package', 'id' => $this->stored->id])
        ->and(collect($entities['packages'])->pluck('barcode')->all())->not->toContain('S-1');

    // Tournée annulée : le colis non livré revient au stock du dépôt.
    $tour->update(['status' => TourStatus::CANCELLED]);
    [$back] = ($this->bootstrap)();
    expect(collect($back['packages'])->pluck('barcode')->all())->toContain('S-1');
});
