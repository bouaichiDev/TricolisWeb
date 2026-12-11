<?php

use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\DepotTours;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Support\DriverLoading;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;

/**
 * Le coût de `changes` : les colis touchés se cherchent à part, source par source, avant la requête du stock ; les lignes
 * d'une tournée se lisent d'une seule jointure ; une page de colis part de la clé primaire. Rien de ce qui est servi ne change.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->depot = $this->s->tour->depot;
    $this->b1 = Package::where('barcode', 'B-1')->sole();
    $this->b1->update(['current_stock_location_id' => StockLocation::factory()->forDepot($this->depot)->create()->id]);
    $line = OrderLine::factory()->create(['order_id' => $this->b1->order_id]);
    $this->content = PackageOrderLine::create(['package_id' => $this->b1->id, 'order_line_id' => $line->id, 'quantity' => 1]);
    $this->anomaly = PackageAnomaly::forceCreate([
        'organization_id' => $this->s->org->id, 'package_id' => $this->b1->id, 'anomaly_type' => AnomalyCodes::missing(), 'status' => AnomalyCodes::found(), 'source' => 'test', 'opened_at' => now(),
    ]);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    Carbon::setTestNow(now()->addDay());
    $this->since = CarbonImmutable::now()->subMinute();
    $this->served = fn (): array => array_column($this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/changes?'.http_build_query([
        'scope' => "depot:{$this->depot->id}", 'since' => SyncCursor::encode($this->since),
    ]))->assertOk()->json('upserts.packages'), 'barcode');
});

it('sert un colis touché par chacune de ses sources, et aucun tant que rien ne bouge', function (string $source): void {
    expect(($this->served)())->toBe([]);
    Carbon::setTestNow(now()->addSecond());

    match ($source) {
        'colis' => $this->b1->touch(),
        'lien de réception' => ReceptionPackage::where('package_id', $this->b1->id)->sole()->touch(),
        'contenu' => $this->content->touch(),
        'ligne de service' => OrderServicePackage::where('package_id', $this->b1->id)->sole()->touch(),
        'anomalie' => $this->anomaly->touch(),
    };

    expect(($this->served)())->toBe(['B-1']);
})->with(['colis', 'lien de réception', 'contenu', 'ligne de service', 'anomalie']);

it('ne lit pas le stock quand rien n’a été touché', function (): void {
    DB::enableQueryLog();

    $changes = app(DepotStock::class)->changes($this->s->org->id, $this->depot->id, $this->since);
    $packages = collect(DB::getQueryLog())->pluck('query')->filter(static fn (string $query): bool => str_starts_with($query, 'select * from `packages`'));

    expect($changes['packages'])->toBe([])->and($packages->all())->toBe([]);
});

it('lit les lignes d’une tournée en un nombre de requêtes qui ne suit pas le volume', function (): void {
    $count = function (): array {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $rows = app(DepotTours::class)->lines($this->s->org->id, $this->depot->id, [$this->s->tour->id]);

        return [count($rows), count(DB::getQueryLog())];
    };
    [$before, $queries] = $count();
    $order = $this->b1->order;
    foreach (range(1, 6) as $i) {
        MobileTours::plan($this->s->tour, $order, [Package::factory()->create(['order_id' => $order->id, 'barcode' => "V-{$i}"])], $i + 1);
    }

    [$after, $same] = $count();

    expect($after)->toBe($before + 6)->and($same)->toBe($queries)->and($queries)->toBeLessThan(5);
});

it('part de la clé primaire pour une page de colis : l’ordre par identifiant ne trie plus tout le stock', function (): void {
    DB::enableQueryLog();

    app(DepotStock::class)->page($this->s->org->id, $this->depot->id, null, 2);

    expect(collect(DB::getQueryLog())->pluck('query')->first(static fn (string $query): bool => str_contains($query, 'from `packages`')))->toContain('force index (PRIMARY)');
});

it('ne lit pas ce qu’une autre organisation a touché : son colis n’entre dans aucune requête', function (): void {
    $foreign = Package::factory()->create(['barcode' => 'AUTRE-ORG']);
    expect($foreign->order->organization_id)->not->toBe($this->s->org->id);
    DB::enableQueryLog();

    $changes = app(DepotStock::class)->changes($this->s->org->id, $this->depot->id, $this->since);

    $bindings = collect(DB::getQueryLog())->flatMap(static fn (array $query): array => $query['bindings']);
    expect($bindings)->not->toContain($foreign->id)->and($changes['packages'])->toBe([]);
});
