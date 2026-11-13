<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\Referentials;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Statuses\Models\Status;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Database\MorphMap;
use Database\Seeders\StatusSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Écart 13 : un emplacement « temporaire » (quai, zone tampon) du référentiel `stock_location`
 * accepte le rangement comme un emplacement actif ; l'application le reconnaît pour le signaler.
 * Un emplacement inactif reste refusé.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $this->depot, '45879', ['B-1']);
    ReceptionPackage::query()->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);
    $this->dock = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => '#QUAI-1', 'barcode' => 'LOC-Q1', 'status' => 'temporary']);
    StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'X-99', 'barcode' => 'LOC-X99', 'status' => 'inactive']);
    $this->b1 = Package::where('barcode', 'B-1')->sole();

    $this->store = fn (string $location): array => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
            'operationId' => (string) Str::uuid(), 'type' => 'package.store', 'dependsOn' => [], 'entityVersion' => null,
            'target' => ['type' => 'package', 'id' => $this->b1->id], 'occurredAtDevice' => '2026-11-13T08:00:00+01:00',
            'payload' => ['depotId' => $this->depot->id, 'packageBarcode' => 'B-1', 'locationBarcode' => $location, 'expectedLocationId' => null],
        ]]])->assertOk()->json('results.0');
});

it('sème le statut « Temporaire » une seule fois, sans réécrire un libellé réglé', function (): void {
    Status::where('source', MorphMap::STOCK_LOCATION)->where('code', 'temporary')->update(['label' => 'Zone tampon']);
    $this->seed(StatusSeeder::class);

    expect(Status::where('source', MorphMap::STOCK_LOCATION)->where('code', 'temporary')->sole()->label)->toBe('Zone tampon');
});

it('range sur un emplacement temporaire', function (): void {
    $result = ($this->store)('LOC-Q1');

    expect($result['result'])->toBe('accepted')
        ->and($result['data']['locationCode'])->toBe('#QUAI-1')
        ->and($this->b1->fresh()->current_stock_location_id)->toBe($this->dock->id);
});

it('refuse toujours un emplacement inactif', function (): void {
    expect(($this->store)('LOC-X99')['code'])->toBe('invalid')
        ->and($this->b1->fresh()->current_stock_location_id)->toBeNull();
});

it('sert l’emplacement temporaire avec son statut, et les statuts à signaler', function (): void {
    $served = collect(app(DepotStock::class)->locations($this->depot->id));
    $settings = app(Referentials::class)->all();

    expect($served->firstWhere('code', '#QUAI-1')['status'])->toBe('temporary')
        ->and($served->pluck('code'))->not->toContain('X-99')
        ->and($settings['settings']['storage'])->toBe(['locationStatuses' => ['active', 'temporary'], 'temporaryLocationStatuses' => ['temporary']])
        ->and(collect($settings['statuses'])->where('source', MorphMap::STOCK_LOCATION)->firstWhere('code', 'temporary')['label'])->toBe('Temporaire');
});
