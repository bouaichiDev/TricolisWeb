<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Sync\DepotTours;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageBarcode;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Codes-barres alternatifs (objectif 2) : le code externe scanné au dépôt est associé à un colis déjà déclaré ;
 * ensuite, la référence Tricolis et le code externe désignent le même colis partout (réception, chauffeur).
 * Jamais de doublon, jamais un code pour deux colis ; désactivé, il ne résout plus.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->b1 = Package::where('barcode', 'B-1')->sole();
    $this->depotId = ReceptionPackage::where('package_id', $this->b1->id)->sole()->reception->depot_id;
    $this->agent = MobileUsers::headers($this, 'agent@depot.test');
    $this->op = fn (string $type, array $payload, array $headers): array => $this->withHeaders($headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'package', 'id' => $payload['packageId'] ?? 'x'], 'occurredAtDevice' => '2026-11-16T08:00:00+01:00', 'payload' => $payload,
    ]]])->assertOk()->json('results.0');
    $this->alias = fn (string $code, array $extra = []): array => ($this->op)('package.alias.add', ['depotId' => $this->depotId, 'packageId' => $this->b1->id, 'code' => $code, ...$extra], $this->agent);
});

it('associe un code externe, rejoué sans doublon, et le résout vers le même colis', function (): void {
    $first = ($this->alias)('EXT-458963214');
    ($this->alias)('EXT-458963214');

    expect($first)->toMatchArray(['result' => 'accepted'])->and($first['data']['aliases'])->toBe(['EXT-458963214'])
        ->and(PackageBarcode::count())->toBe(1)->and(Package::count())->toBe(3)
        ->and(Package::withCode('EXT-458963214')->sole()->id)->toBe($this->b1->id)
        ->and(Package::withCode('B-1')->sole()->id)->toBe($this->b1->id)
        ->and(AuditLog::where('action', 'package.barcode_added')->count())->toBe(1);
});

it('refuse un code déjà référence d’un colis ou associé à un autre colis', function (): void {
    ($this->alias)('EXT-1');
    $b2 = Package::where('barcode', 'B-2')->sole();

    expect(($this->alias)('B-2'))->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->op)('package.alias.add', ['depotId' => $this->depotId, 'packageId' => $b2->id, 'code' => 'EXT-1'], $this->agent))->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);
});

it('le chauffeur charge par le code externe, servi avec la ligne de sa tournée', function (): void {
    ($this->alias)('EXT-777');

    $line = collect(app(DepotTours::class)->lines($this->s->org->id, null, [$this->s->tour->id]))->firstWhere('package.barcode', 'B-1');
    $loaded = $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1,
        'operations' => [DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'EXT-777'])]])->assertOk()->json('results.0');

    expect($line['package']['aliases'])->toBe(['EXT-777'])
        ->and($loaded['result'])->toBe('accepted')->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('désactive un code : il ne résout plus, et ne peut pas passer à un autre colis', function (): void {
    ($this->alias)('EXT-9');
    $off = ($this->alias)('EXT-9', ['active' => false, 'reason' => 'Étiquette arrachée']);

    expect($off['data'])->toMatchArray(['status' => 'inactive', 'aliases' => []])
        ->and(Package::withCode('EXT-9')->exists())->toBeFalse()
        ->and(($this->op)('package.alias.add', ['depotId' => $this->depotId, 'packageId' => Package::where('barcode', 'B-2')->value('id'), 'code' => 'EXT-9'], $this->agent))->toMatchArray(['result' => 'rejected']);
});

it('au back-office : historique et désactivation motivée ; un colis d’ailleurs reste caché', function (): void {
    $api = fn () => $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->s->org->id]);
    $id = $api()->postJson("/api/v1/packages/{$this->b1->id}/barcodes", ['code' => 'EXT-BO', 'reason' => 'Code client'])->assertCreated()->json('data.id');
    $api()->postJson("/api/v1/packages/{$this->b1->id}/barcodes/{$id}/deactivate", ['reason' => ''])->assertUnprocessable();
    $api()->postJson("/api/v1/packages/{$this->b1->id}/barcodes/{$id}/deactivate", ['reason' => 'Doublon'])->assertOk()->assertJsonPath('data.status', 'inactive');

    $api()->getJson("/api/v1/packages/{$this->b1->id}/barcodes")->assertOk()->assertJsonPath('data.0.code', 'EXT-BO');
    $api()->getJson('/api/v1/packages/'.Package::factory()->create()->id.'/barcodes')->assertNotFound();
});

it('renvoie le colis dans le flux différentiel du dépôt avec son nouveau code (vu sur le téléphone)', function (): void {
    $location = StockLocation::create(['depot_id' => $this->depotId, 'location_code' => 'A-01', 'barcode' => 'A-01', 'status' => 'active']);
    $this->b1->forceFill(['current_stock_location_id' => $location->id])->save();
    // Au-delà du recouvrement du curseur (`mobile.sync.cursor_overlap_seconds`) : seul un colis touché depuis revient.
    $this->travel(10)->minutes();
    $cursor = $this->withHeaders($this->agent)->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->depotId}")->assertOk()->json('cursor');
    ($this->alias)('EXT-DRV-1');
    $changes = $this->withHeaders($this->agent)->getJson("/api/v1/mobile/sync/changes?scope=depot:{$this->depotId}&since={$cursor}")->assertOk()->json('upserts.packages');

    expect(collect($changes)->firstWhere('id', $this->b1->id)['aliases'] ?? null)->toBe(['EXT-DRV-1']);
});
