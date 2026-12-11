<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Queries\ReceptionListQuery;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Refuser un colis présenté (AppIndoor B8 « package refusé ») : droit distinct `receptions.refuse`,
 * motif écrit obligatoire, motif codé quand la liste existe. Le colis refusé n'entre pas au dépôt :
 * pas compté reçu, absent du stock servi, aucune anomalie ouverte.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->grant = function (): void {
        $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
        RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => Permission::where('code', 'receptions.refuse')->value('id')]);
    };
    $this->refuse = fn (array $payload = []): array => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'reception.package.check', 'dependsOn' => [],
        'target' => ['type' => 'reception', 'id' => $this->reception->id], 'entityVersion' => null,
        'occurredAtDevice' => '2026-11-15T08:00:00+01:00',
        'payload' => ['receptionId' => $this->reception->id, 'packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'refused', 'comment' => 'Emballage éventré', ...$payload],
    ]]])->assertOk()->json('results.0');
    $this->push = fn (string $barcode) => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'reception.package.check', 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'reception', 'id' => $this->reception->id], 'occurredAtDevice' => '2026-11-15T08:00:00+01:00',
        'payload' => ['receptionId' => $this->reception->id, 'packageBarcode' => $barcode, 'presence' => 'received', 'condition' => 'intact'],
    ]]])->assertOk();
    $this->link = fn (string $barcode): ReceptionPackage => ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', $barcode))->sole();
});

it('refuse sans le droit `receptions.refuse`, même à qui peut constater', function (): void {
    expect(($this->refuse)())->toMatchArray(['result' => 'rejected', 'code' => 'forbidden'])
        ->and(($this->link)('B-1')->status)->toBe('pending');
});

it('enregistre le refus avec son motif, sans anomalie, et le colis n’entre pas au dépôt', function (): void {
    ($this->grant)();

    $result = ($this->refuse)();

    expect($result['result'])->toBe('accepted')
        ->and($result['data'])->toMatchArray(['barcode' => 'B-1', 'presence' => 'received', 'condition' => 'refused', 'comment' => 'Emballage éventré'])
        ->and(PackageAnomaly::count())->toBe(0);

    ($this->push)('B-2');
    expect(app(DepotStock::class)->atDepot($this->org->id, $this->depot->id)->pluck('barcode')->all())->toBe(['B-2']);

    $counted = ReceptionListQuery::withCounts(Reception::whereKey($this->reception->id))->sole();
    expect((int) $counted->packages_received)->toBe(1)->and((int) $counted->packages_refused)->toBe(1);
});

it('exige un motif écrit, et un motif codé connu quand la liste est remplie', function (): void {
    ($this->grant)();

    expect(($this->refuse)(['comment' => null]))->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);

    config(['receptions.refusal_causes' => ['wrong_customer' => 'Client erroné']]);
    expect(($this->refuse)())->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->refuse)(['causeCode' => 'inconnu']))->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->refuse)(['causeCode' => 'wrong_customer'])['result'])->toBe('accepted');
});
