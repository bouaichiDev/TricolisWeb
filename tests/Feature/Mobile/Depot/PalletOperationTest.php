<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Sync\DepotPallets;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Palettes du dépôt : créées hors ligne (identifiant de l'appareil), chargées de colis reçus, placées ; les colis
 * suivent leur palette ; un colis ne se range pas seul tant qu'il est sur une palette ; tout est tracé.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2', 'B-3']);
    $this->location = fn (string $code, ?Depot $depot = null) => StockLocation::create(['depot_id' => ($depot ?? $this->depot)->id, 'location_code' => $code, 'barcode' => $code, 'status' => 'active']);
    $this->a1 = ($this->location)('A-01');
    $this->a2 = ($this->location)('A-02');
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->op = fn (string $type, array $payload, ?string $depotId = null): array => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'pallet', 'id' => $payload['palletId'] ?? 'x'], 'occurredAtDevice' => '2026-11-15T08:00:00+01:00',
        'payload' => ['depotId' => $depotId ?? $this->depot->id, ...$payload],
    ]]])->assertOk()->json('results.0');
    $this->received = function (string ...$codes): void {
        ReceptionPackage::where('reception_id', $this->reception->id)->whereHas('package', fn ($q) => $q->whereIn('barcode', $codes))
            ->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked', 'checked_at' => now()]);
    };
    $this->p1 = (string) Str::ulid();
    $this->p2 = (string) Str::ulid();
});

it('crée une palette hors ligne, rejouée sans doublon, avec une référence dérivée de son identifiant', function (): void {
    $first = ($this->op)('pallet.create', ['palletId' => $this->p1]);
    ($this->op)('pallet.create', ['palletId' => $this->p1]);

    expect($first['result'])->toBe('accepted')->and($first['data']['reference'])->toBe(Pallet::referenceFor($this->p1))
        ->and(Pallet::count())->toBe(1)->and(DepotMovement::where('kind', 'pallet_created')->count())->toBe(1);
});

it('charge des colis reçus, en déplace un vers une autre palette, place la palette : les colis suivent', function (): void {
    ($this->received)('B-1', 'B-2');
    ($this->op)('pallet.create', ['palletId' => $this->p1]);
    ($this->op)('pallet.create', ['palletId' => $this->p2]);
    ($this->op)('pallet.package.add', ['palletId' => $this->p1, 'packageBarcode' => 'B-1']);
    ($this->op)('pallet.package.add', ['palletId' => $this->p1, 'packageBarcode' => 'B-2']);
    $moved = ($this->op)('pallet.package.add', ['palletId' => $this->p2, 'packageBarcode' => 'B-2']);
    $stored = ($this->op)('pallet.store', ['palletId' => $this->p1, 'locationBarcode' => 'A-01', 'expectedLocationId' => null]);

    $b1 = Package::where('barcode', 'B-1')->sole();
    expect($moved['data']['packageIds'])->toBe([Package::where('barcode', 'B-2')->value('id')])
        ->and($stored['data'])->toMatchArray(['locationCode' => 'A-01', 'packageIds' => [$b1->id]])
        ->and($b1->current_stock_location_id)->toBe($this->a1->id)
        ->and(DepotMovement::where('kind', 'package_palletized')->whereNotNull('from_pallet_id')->count())->toBe(1)
        ->and(DepotMovement::where('kind', 'pallet_stored')->count())->toBe(1);
});

it('refuse un colis non reçu, un colis attendu ailleurs, et le rangement seul d’un colis sur palette', function (): void {
    ($this->received)('B-1');
    ($this->op)('pallet.create', ['palletId' => $this->p1]);
    ($this->op)('pallet.package.add', ['palletId' => $this->p1, 'packageBarcode' => 'B-1']);

    expect(($this->op)('pallet.package.add', ['palletId' => $this->p1, 'packageBarcode' => 'B-3']))->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])
        ->and(($this->op)('package.store', ['packageBarcode' => 'B-1', 'locationBarcode' => 'A-02', 'expectedLocationId' => null]))->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);
});

it('met en conflit un déplacement fondé sur un emplacement périmé, et démonte la palette sans bouger ses colis', function (): void {
    ($this->received)('B-1');
    ($this->op)('pallet.create', ['palletId' => $this->p1]);
    ($this->op)('pallet.package.add', ['palletId' => $this->p1, 'packageBarcode' => 'B-1']);
    ($this->op)('pallet.store', ['palletId' => $this->p1, 'locationBarcode' => 'A-01', 'expectedLocationId' => null]);

    $late = ($this->op)('pallet.store', ['palletId' => $this->p1, 'locationBarcode' => 'A-02', 'expectedLocationId' => null]);
    ($this->op)('pallet.store', ['palletId' => $this->p1, 'dismantle' => true]);

    expect($late['result'])->toBe('conflict')->and($late['current']['locationCode'])->toBe('A-01')
        ->and(Pallet::sole()->status)->toBe('dismantled')
        ->and(Package::where('barcode', 'B-1')->value('current_stock_location_id'))->toBe($this->a1->id)
        ->and(app(DepotPallets::class)->snapshot($this->depot->id))->toBe([]);
});

it('ne sert pas un dépôt d’un autre compte, et refuse sans le droit `pallets.manage`', function (): void {
    $other = Depot::factory()->forAgency($this->depot->agency)->create();
    expect(($this->op)('pallet.create', ['palletId' => $this->p1], $other->id))->toMatchArray(['result' => 'rejected', 'code' => 'not_found']);

    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'pallets.manage')->value('id'))->delete();
    expect(($this->op)('pallet.create', ['palletId' => $this->p2]))->toMatchArray(['result' => 'rejected', 'code' => 'forbidden']);
});
