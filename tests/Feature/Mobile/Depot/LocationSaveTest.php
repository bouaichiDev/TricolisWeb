<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * `location.save` (objectif 1) : un emplacement créé hors ligne (identifiant de l'appareil), retrouvé par scan, où l'on
 * place une palette dont on retrouve les colis. Code unique dans le dépôt ; modification ; droits ; dépôt servi.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $reception = Receptions::reception($customer, $this->depot, '45879', ['B-1']);
    ReceptionPackage::where('reception_id', $reception->id)->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked', 'checked_at' => now()]);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->op = fn (string $type, array $payload): array => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null, 'target' => ['type' => 'location', 'id' => 'x'],
        'occurredAtDevice' => '2026-11-16T08:00:00+01:00', 'payload' => ['depotId' => $this->depot->id, ...$payload],
    ]]])->assertOk()->json('results.0');
    $this->id = (string) Str::ulid();
});

it('crée un emplacement avec l’identifiant de l’appareil, rejoué sans doublon, audité', function (): void {
    $first = ($this->op)('location.save', ['locationId' => $this->id, 'code' => 'B-02-03', 'barcode' => 'LOC-B0203', 'zone' => 'B', 'aisle' => '02', 'level' => '3']);
    ($this->op)('location.save', ['locationId' => $this->id, 'code' => 'B-02-03', 'barcode' => 'LOC-B0203', 'zone' => 'B', 'aisle' => '02', 'level' => '3']);

    expect($first['result'])->toBe('accepted')->and($first['data'])->toMatchArray(['id' => $this->id, 'code' => 'B-02-03', 'barcode' => 'LOC-B0203'])
        ->and(StockLocation::where('depot_id', $this->depot->id)->count())->toBe(1)
        ->and(AuditLog::where('action', 'stock_location.created')->count())->toBe(1);
});

it('refuse un code déjà pris dans le dépôt, et modifie un emplacement existant', function (): void {
    ($this->op)('location.save', ['locationId' => $this->id, 'code' => 'A-01']);

    expect(($this->op)('location.save', ['locationId' => (string) Str::ulid(), 'code' => 'A-01']))->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->op)('location.save', ['locationId' => $this->id, 'code' => 'A-01', 'zone' => 'A', 'status' => 'temporary'])['data'])->toMatchArray(['zone' => 'A', 'status' => 'temporary']);
});

it('place une palette sur l’emplacement créé, retrouvé par son code-barres, et en retrouve les colis', function (): void {
    ($this->op)('location.save', ['locationId' => $this->id, 'code' => 'C-01', 'barcode' => 'LOC-C01']);
    $pallet = (string) Str::ulid();
    ($this->op)('pallet.create', ['palletId' => $pallet]);
    ($this->op)('pallet.package.add', ['palletId' => $pallet, 'packageBarcode' => 'B-1']);
    $stored = ($this->op)('pallet.store', ['palletId' => $pallet, 'locationBarcode' => 'LOC-C01', 'expectedLocationId' => null]);

    expect($stored['data'])->toMatchArray(['locationCode' => 'C-01'])
        ->and(Package::where('current_stock_location_id', $this->id)->pluck('barcode')->all())->toBe(['B-1']);
});

it('refuse sans le droit de créer, et cache un dépôt non servi', function (): void {
    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'stock_locations.create')->value('id'))->delete();

    expect(($this->op)('location.save', ['locationId' => $this->id, 'code' => 'Z-1']))->toMatchArray(['result' => 'rejected', 'code' => 'forbidden'])
        ->and(($this->op)('location.save', ['locationId' => $this->id, 'code' => 'Z-1', 'depotId' => (string) Str::ulid()]))->toMatchArray(['result' => 'rejected', 'code' => 'not_found']);
});
