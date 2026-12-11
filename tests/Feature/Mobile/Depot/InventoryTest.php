<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\DepotFlows\Models\PackageInventoryScan;
use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Inventaire des colis (objectif 6) : liste attendue figée, scans gardés tels quels, écarts calculés (trouvé, mal rangé,
 * manquant, inattendu avec sa raison, doublons), décision d'un responsable. Le stock n'est jamais corrigé d'office.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2', 'B-3']);
    Receptions::reception($customer, Depot::factory()->forAgency($this->depot->agency)->create(), '777', ['F-1']);
    $this->a1 = StockLocation::create(['depot_id' => $this->depot->id, 'location_code' => 'A-01', 'barcode' => 'A-01', 'zone_code' => 'Z1', 'status' => 'active']);
    $this->a2 = StockLocation::create(['depot_id' => $this->depot->id, 'location_code' => 'A-02', 'barcode' => 'A-02', 'zone_code' => 'Z1', 'status' => 'active']);
    Package::whereIn('barcode', ['B-1', 'B-2'])->update(['current_stock_location_id' => $this->a1->id]);
    Package::where('barcode', 'B-3')->update(['current_stock_location_id' => $this->a2->id]);
    $this->id = (string) Str::ulid();
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    // Un appel du back-office (actingAs) ne doit pas se mêler au jeton mobile qui suit.
    $this->op = fn (string $type, array $payload): array => tap($this, static fn () => app('auth')->forgetGuards())->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null, 'target' => ['type' => 'package_inventory', 'id' => $this->id],
        'payload' => ['inventoryId' => $this->id, 'depotId' => $this->depot->id, ...$payload],
    ]]])->assertOk()->json('results.0');
    $this->scan = fn (string $code, ?StockLocation $at, ?string $scanId = null): array => ($this->op)('inventory.scan', ['scanId' => $scanId ?? (string) Str::ulid(), 'code' => $code, 'locationId' => $at?->id]);
    $this->api = fn () => $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->org->id]);
});

it('fige la liste, garde les scans tels quels, calcule les écarts sans toucher au stock', function (): void {
    $opened = ($this->op)('inventory.open', ['scope' => 'zone', 'zoneCode' => 'Z1']);
    $replayId = (string) Str::ulid();
    ($this->scan)('B-1', $this->a1, $replayId);
    ($this->scan)('B-1', $this->a1, $replayId);
    ($this->scan)('B-1', $this->a1);
    ($this->scan)('B-3', $this->a1);
    ($this->scan)('XYZ-INCONNU', $this->a1);
    ($this->scan)('F-1', $this->a2);
    $submitted = ($this->op)('inventory.submit', []);
    $late = ($this->scan)('B-2', $this->a1);
    $report = ($this->api)()->getJson("/api/v1/package-inventories/{$this->id}")->assertOk()->json('data.report');

    expect($opened['data']['expected'])->toHaveCount(3)->and($submitted['data']['status'])->toBe('submitted')->and($late['code'])->toBe('invalid')
        ->and(PackageInventoryScan::count())->toBe(5)
        ->and($report['counts'])->toMatchArray(['expected' => 3, 'found' => 1, 'misplaced' => 1, 'missing' => 1, 'unexpected' => 2, 'duplicates' => 1])
        ->and(collect($report['missing'])->pluck('barcode')->all())->toBe(['B-2'])
        ->and(collect($report['misplaced'])->first())->toMatchArray(['barcode' => 'B-3', 'expectedLocation' => 'A-02', 'scannedLocation' => 'A-01'])
        ->and(collect($report['unexpected'])->pluck('reason', 'code')->all())->toBe(['F-1' => 'elsewhere', 'XYZ-INCONNU' => 'unknown_code'])
        ->and(Package::where('barcode', 'B-2')->value('current_stock_location_id'))->toBe($this->a1->id)
        ->and(app(DepotStock::class)->atDepot($this->org->id, $this->depot->id)->count())->toBe(3);
});

it('un responsable valide ou rejette (motif exigé) ; l’agent de comptage ne décide pas ; rien ne bouge au stock', function (): void {
    ($this->op)('inventory.open', ['scope' => 'location', 'locationId' => $this->a1->id]);
    ($this->scan)('B-1', $this->a1);
    $early = ($this->api)()->postJson("/api/v1/package-inventories/{$this->id}/decide", ['decision' => 'validate'])->assertUnprocessable();
    ($this->op)('inventory.submit', []);
    $agent = User::where('email', 'agent@depot.test')->sole();
    $this->actingAs($agent)->withHeaders(['X-Organization-Id' => $this->org->id])->postJson("/api/v1/package-inventories/{$this->id}/decide", ['decision' => 'validate'])->assertForbidden();
    ($this->api)()->postJson("/api/v1/package-inventories/{$this->id}/decide", ['decision' => 'reject'])->assertUnprocessable();
    $done = ($this->api)()->postJson("/api/v1/package-inventories/{$this->id}/decide", ['decision' => 'validate', 'note' => 'B-2 cherché : anomalie ouverte à part'])->assertOk();

    expect($done->json('data.status'))->toBe('validated')->and($done->json('data.report.counts.missing'))->toBe(1)
        ->and(Package::where('barcode', 'B-2')->value('current_stock_location_id'))->toBe($this->a1->id);
});

it('refuse un second inventaire sur un périmètre qui chevauche, et un périmètre inconnu', function (): void {
    ($this->op)('inventory.open', ['scope' => 'depot']);
    $this->id = (string) Str::ulid();
    $overlap = ($this->op)('inventory.open', ['scope' => 'zone', 'zoneCode' => 'Z1']);
    $this->id = (string) Str::ulid();
    $unknown = ($this->op)('inventory.open', ['scope' => 'zone', 'zoneCode' => 'NOPE']);

    expect($overlap['code'])->toBe('invalid')->and($unknown['code'])->toBe('invalid')->and(PackageInventory::count())->toBe(1);
});
