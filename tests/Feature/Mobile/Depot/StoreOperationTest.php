<?php

use App\Modules\Agencies\Models\Depot;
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
 * `package.store` : ranger un colis du dépôt à un de ses emplacements actifs.
 * L'emplacement vu par l'agent (`expectedLocationId`) arbitre : changé
 * entre-temps, c'est un conflit, jamais un écrasement.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $other = Depot::factory()->forAgency($this->depot->agency)->create();
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $this->depot, '45879', ['B-1']);
    Receptions::reception($customer, $other, '99999', ['F-1']);
    ReceptionPackage::query()->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);

    $this->shelf = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01', 'barcode' => 'LOC-A01']);
    $this->spare = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-02', 'barcode' => 'LOC-A02']);
    StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'X-99', 'barcode' => 'LOC-X99', 'status' => 'inactive']);
    StockLocation::factory()->forDepot($other)->create(['location_code' => 'Z-01', 'barcode' => 'LOC-Z01']);
    $this->b1 = Package::where('barcode', 'B-1')->sole();

    $this->op = fn (array $payload): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'package.store', 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'package', 'id' => $this->b1->id], 'occurredAtDevice' => '2026-10-31T08:00:00+01:00',
        'payload' => ['depotId' => $this->depot->id, 'packageBarcode' => 'B-1', 'locationBarcode' => 'LOC-A01', 'expectedLocationId' => null, ...$payload],
    ];
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->audits = fn (): int => AuditLog::where('action', 'package.stored')->where('entity_id', $this->b1->id)->count();
});

it('range un colis, une seule fois même rejoué', function (): void {
    $operation = ($this->op)([]);

    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([$operation]);
    [$same] = ($this->push)([($this->op)(['expectedLocationId' => $this->shelf->id])]);

    expect($first)->toMatchArray(['result' => 'accepted'])
        ->and($first['data']['locationCode'])->toBe('A-01')
        ->and($again)->toEqual($first)
        ->and($same['result'])->toBe('accepted')
        ->and($this->b1->fresh()->current_stock_location_id)->toBe($this->shelf->id)
        ->and(($this->audits)())->toBe(1);
});

it('refuse un emplacement inactif, inconnu ou d’un autre dépôt', function (string $barcode): void {
    [$result] = ($this->push)([($this->op)(['locationBarcode' => $barcode])]);

    expect($result['code'])->toBe('invalid')->and($this->b1->fresh()->current_stock_location_id)->toBeNull();
})->with(['LOC-X99', 'LOC-Z01', 'NOPE']);

it('ne trouve pas un colis hors du dépôt servi, ni un dépôt non servi', function (array $payload): void {
    [$result] = ($this->push)([($this->op)($payload)]);

    expect($result['code'])->toBe('not_found');
})->with([
    'colis d’un autre dépôt' => [['packageBarcode' => 'F-1']],
    'dépôt inexistant' => [['depotId' => '01JZZZZZZZZZZZZZZZZZZZZZZZ']],
]);

it('ne range pas dans un dépôt existant que l’agent ne sert pas', function (): void {
    $other = Depot::whereKeyNot($this->depot->id)->whereHas('agency', fn ($q) => $q->where('organization_id', $this->org->id))->firstOrFail();

    [$result] = ($this->push)([($this->op)(['depotId' => $other->id, 'packageBarcode' => 'F-1', 'locationBarcode' => 'LOC-Z01'])]);

    expect($result['code'])->toBe('not_found');
});

it('préfère le code-barres d’un emplacement au code d’un autre', function (): void {
    $labelled = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'B-07', 'barcode' => 'A-02']);

    [$result] = ($this->push)([($this->op)(['locationBarcode' => 'A-02'])]);

    expect($result['result'])->toBe('accepted')->and($this->b1->fresh()->current_stock_location_id)->toBe($labelled->id);
});

it('met en conflit un rangement décidé sur un emplacement périmé', function (): void {
    $this->b1->update(['current_stock_location_id' => $this->spare->id]);

    [$result] = ($this->push)([($this->op)(['expectedLocationId' => null])]);

    expect($result['result'])->toBe('conflict')
        ->and($result['current']['locationCode'])->toBe('A-02')
        ->and($this->b1->fresh()->current_stock_location_id)->toBe($this->spare->id)
        ->and(($this->audits)())->toBe(0);
});

it('refuse le rangement sans le droit packages.store', function (): void {
    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'packages.store')->value('id'))->delete();

    [$result] = ($this->push)([($this->op)([])]);

    expect($result['code'])->toBe('forbidden');
});
