<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Identity\Models\User;
use App\Modules\Orders\Models\Order;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ProvisionalPackage;
use App\Modules\Stock\Models\StockLocation;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Colis sans fiche (objectif 3) : enregistré au dépôt hors ligne, identifié par Tricolis, placé ; rapproché ensuite
 * d'un colis déclaré (codes associés) ou créé dans une commande existante. Jamais de doublon, jamais deux rapprochements.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $this->customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($this->customer, $this->depot, '45879', ['B-1']);
    $this->location = StockLocation::create(['depot_id' => $this->depot->id, 'location_code' => 'Q-01', 'barcode' => 'Q-01', 'status' => 'temporary']);
    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => Permission::where('code', 'packages.create_exceptional')->value('id')]);
    $this->id = (string) Str::ulid();
    $this->create = fn (array $extra = []): array => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'package.provisional.create', 'dependsOn' => [], 'entityVersion' => null, 'target' => ['type' => 'provisional_package', 'id' => $this->id],
        'occurredAtDevice' => '2026-11-16T08:00:00+01:00',
        'payload' => ['provisionalId' => $this->id, 'depotId' => $this->depot->id, 'receptionId' => $this->reception->id, 'externalCode' => 'EXT-NEW-1',
            'description' => 'Carton sans étiquette', 'weight' => 4.5, 'condition' => 'intact', 'reason' => 'Arrivé sans fiche avec la réception', 'locationId' => $this->location->id, ...$extra],
    ]]])->assertOk()->json('results.0');
    $this->api = fn () => $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->org->id]);
});

it('enregistre un colis sans fiche, identifié et placé, sans créer de colis, rejoué sans doublon', function (): void {
    $first = ($this->create)();
    ($this->create)();

    expect($first['result'])->toBe('accepted')->and($first['data'])->toMatchArray(['barcode' => ProvisionalPackage::barcodeFor(mb_strtoupper($this->id)), 'locationCode' => 'Q-01'])
        ->and(ProvisionalPackage::count())->toBe(1)->and(Package::count())->toBe(1)
        ->and(ProvisionalPackage::sole()->customer_id)->toBe($this->customer->id)
        ->and(AuditLog::where('action', 'provisional_package.created')->count())->toBe(1);
});

it('refuse un code externe qui désigne déjà un colis, et exige un motif', function (): void {
    expect(($this->create)(['externalCode' => 'B-1']))->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->create)(['reason' => 'x']))->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);
});

it('rapproche d’un colis déclaré : codes associés, emplacement repris, aucun doublon, une seule fois', function (): void {
    ($this->create)();
    $b1 = Package::where('barcode', 'B-1')->sole();
    $provisional = ProvisionalPackage::sole();

    ($this->api)()->postJson("/api/v1/provisional-packages/{$provisional->id}/reconcile", ['mode' => 'existing', 'packageId' => $b1->id])->assertOk()->assertJsonPath('data.status', 'reconciled');
    ($this->api)()->postJson("/api/v1/provisional-packages/{$provisional->id}/reconcile", ['mode' => 'existing', 'packageCode' => 'B-1'])->assertUnprocessable();

    expect(Package::count())->toBe(1)
        ->and(Package::withCode($provisional->barcode)->sole()->id)->toBe($b1->id)
        ->and(Package::withCode('EXT-NEW-1')->sole()->id)->toBe($b1->id)
        ->and($b1->fresh()->current_stock_location_id)->toBe($this->location->id);
});

it('rapproche par création dans une commande existante, avec l’identification déjà imprimée', function (): void {
    ($this->create)();
    $provisional = ProvisionalPackage::sole();
    $order = Order::where('customer_id', $this->customer->id)->firstOrFail();

    ($this->api)()->postJson("/api/v1/provisional-packages/{$provisional->id}/reconcile", ['mode' => 'create', 'receptionId' => $this->reception->id, 'orderId' => $order->id])->assertOk();

    $created = Package::where('barcode', $provisional->barcode)->sole();
    expect(Package::count())->toBe(2)->and($created->order_id)->toBe($order->id)
        ->and(Package::withCode('EXT-NEW-1')->sole()->id)->toBe($created->id);
});

it('refuse au mobile sans `packages.create_exceptional`, et au back-office sans le droit de rapprocher', function (): void {
    ($this->create)();
    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'packages.create_exceptional')->value('id'))->delete();
    $this->id = (string) Str::ulid();

    expect(($this->create)())->toMatchArray(['result' => 'rejected', 'code' => 'forbidden']);
    $agent = User::where('email', 'agent@depot.test')->sole();
    $this->actingAs($agent)->withHeaders(['X-Organization-Id' => $this->org->id])
        ->postJson('/api/v1/provisional-packages/'.ProvisionalPackage::first()->id.'/reconcile', ['mode' => 'existing', 'packageId' => Package::first()->id])->assertForbidden();
});
