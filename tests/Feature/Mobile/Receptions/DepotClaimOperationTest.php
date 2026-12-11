<?php

use App\Modules\Claims\Models\Claim;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Packages\Models\Package;
use App\Modules\Statuses\Models\Status;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * `depot.claim.create` : une réclamation ouverte au dépôt sur un colis de ses réceptions
 * (AppIndoor D3), par le `Claim` existant : client et commande du colis, aucune tournée.
 */
beforeEach(function (): void {
    $this->seed();
    Status::firstOrCreate(['source' => 'claim', 'code' => 'open'], ['status' => 1, 'label' => 'Ouverte', 'position' => 10, 'is_default' => true, 'active' => true]);
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $this->customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    Receptions::reception($this->customer, $this->depot, '45879', ['B-1']);
    $this->package = Package::where('barcode', 'B-1')->sole();
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->grant = function (): void {
        $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
        RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => Permission::where('code', 'claims.create')->value('id')]);
    };
    $this->claim = fn (array $payload = []): array => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'depot.claim.create', 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'package', 'id' => $this->package->id], 'occurredAtDevice' => '2026-11-15T08:00:00+01:00',
        'payload' => ['depotId' => $this->depot->id, 'packageId' => $this->package->id, 'claimType' => 'damaged', 'description' => 'Carton écrasé à l’arrivée', ...$payload],
    ]]])->assertOk()->json('results.0');
});

it('refuse sans le droit `claims.create`', function (): void {
    expect(($this->claim)())->toMatchArray(['result' => 'rejected', 'code' => 'forbidden'])->and(Claim::count())->toBe(0);
});

it('ouvre une réclamation sur la commande du colis, sans tournée, et ne la double pas', function (): void {
    ($this->grant)();

    $first = ($this->claim)();
    $again = ($this->claim)();
    $claim = Claim::sole();

    expect($first['result'])->toBe('accepted')->and($again['data']['id'])->toBe($first['data']['id'])
        ->and($claim->only(['customer_id', 'order_id', 'tour_id', 'claim_type']))
        ->toBe(['customer_id' => $this->customer->id, 'order_id' => $this->package->order_id, 'tour_id' => null, 'claim_type' => 'damaged'])
        ->and($claim->title)->toContain('B-1');
});

it('ne dit rien d’un colis inconnu du dépôt ni d’un type non configuré', function (): void {
    ($this->grant)();
    $elsewhere = Package::factory()->create();

    expect(($this->claim)(['packageId' => $elsewhere->id]))->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])
        ->and(($this->claim)(['claimType' => 'inventé']))->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);
});
