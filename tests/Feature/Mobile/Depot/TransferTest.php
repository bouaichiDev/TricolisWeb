<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\DepotTransferPackage;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Receptions\Models\DepotUser;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Stock\Models\StockLocation;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Transfert entre dépôts (objectif 5) : préparé et chargé au départ, expédié (partiellement si besoin), réception
 * attendue générée à l'arrivée ; un colis n'est au dépôt d'arrivée qu'une fois constaté reçu, et plus au départ.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->from] = MobileUsers::depotAgent($this->org);
    $this->to = Depot::factory()->forAgency($this->from->agency)->create();
    $member = MobileUsers::member($this->org, RoleSeeder::DEPOT_AGENT_CODE, 'arrivee@depot.test');
    DepotUser::create(['organization_user_id' => $member->id, 'depot_id' => $this->to->id]);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $this->from, '45879', ['B-1', 'B-2', 'B-3']);
    $location = StockLocation::create(['depot_id' => $this->from->id, 'location_code' => 'A-01', 'barcode' => 'A-01', 'status' => 'active']);
    Package::whereIn('barcode', ['B-1', 'B-2', 'B-3'])->update(['current_stock_location_id' => $location->id]);
    $this->id = (string) Str::ulid();
    $this->op = fn (string $type, array $payload, string $email = 'agent@depot.test'): array => $this->withHeaders(MobileUsers::headers($this, $email))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
            'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null, 'target' => ['type' => 'depot_transfer', 'id' => $this->id],
            'payload' => ['transferId' => $this->id, 'depotId' => $this->from->id, ...$payload],
        ]]])->assertOk()->json('results.0');
    $this->prepare = function (): void {
        ($this->op)('depot.transfer.create', ['toDepotId' => $this->to->id, 'transport' => 'Camion VD 1234']);
        ($this->op)('depot.transfer.package', ['packageBarcode' => 'B-1', 'present' => true]);
        ($this->op)('depot.transfer.package', ['packageBarcode' => 'B-2', 'present' => true]);
        ($this->op)('depot.transfer.load', ['packageBarcode' => 'B-1', 'entryMode' => 'scanner']);
    };
    $this->here = fn (Depot $depot): array => app(DepotStock::class)->atDepot($this->org->id, $depot->id)->orderBy('barcode')->pluck('barcode')->all();
});

it('expédie les colis chargés, laisse les autres au départ, attend l’arrivée sans les y compter', function (): void {
    ($this->prepare)();
    $shipped = ($this->op)('depot.transfer.ship', []);
    $again = ($this->op)('depot.transfer.ship', []);
    $reception = Reception::where('depot_id', $this->to->id)->sole();

    expect($shipped['result'])->toBe('accepted')->and($shipped['data']['status'])->toBe('shipped')->and($again['result'])->toBe('accepted')
        ->and(collect($shipped['data']['lines'])->pluck('barcode')->all())->toBe(['B-1'])
        ->and(DepotTransferPackage::where('status', 'removed')->count())->toBe(1)
        ->and($reception->external_number)->toBe(DepotTransfer::referenceFor($this->id))->and($reception->status)->toBe('expected')
        ->and(($this->here)($this->from))->toBe(['B-2', 'B-3'])->and(($this->here)($this->to))->toBe([])
        ->and(Package::where('barcode', 'B-1')->value('current_stock_location_id'))->toBeNull()
        ->and(DepotMovement::where('kind', DepotMovement::PACKAGE_TRANSFERRED_OUT)->count())->toBe(1)
        ->and(AuditLog::where('action', 'depot_transfer.shipped')->count())->toBe(1);
});

it('constate l’arrivée par la réception habituelle : le colis est alors au dépôt d’arrivée, et vu par lui', function (): void {
    ($this->prepare)();
    ($this->op)('depot.transfer.ship', []);
    $reception = Reception::where('depot_id', $this->to->id)->sole();
    $inbound = $this->withHeaders(MobileUsers::headers($this, 'arrivee@depot.test'))->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->to->id}")->json('entities.depotTransfers');
    $check = $this->withHeaders(MobileUsers::headers($this, 'arrivee@depot.test'))->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'reception.package.check', 'dependsOn' => [], 'entityVersion' => null, 'target' => ['type' => 'reception', 'id' => $reception->id],
        'payload' => ['receptionId' => $reception->id, 'packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact'],
    ]]])->assertOk()->json('results.0');
    $arrival = $this->withHeaders(MobileUsers::headers($this, 'arrivee@depot.test'))->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->to->id}")->json('entities.depotTransfers');

    expect($inbound)->toHaveCount(1)->and($inbound[0]['direction'])->toBe('in')->and($check['result'])->toBe('accepted')
        ->and(($this->here)($this->to))->toBe(['B-1'])->and(($this->here)($this->from))->toBe(['B-2', 'B-3'])
        ->and($arrival[0]['lines'][0]['arrival'])->toBe(['presence' => 'received', 'condition' => 'intact']);
});

it('refuse : scan hors transfert (jamais ajouté), colis déjà dans un autre transfert, même dépôt, expédition sans chargement', function (): void {
    ($this->op)('depot.transfer.create', ['toDepotId' => $this->to->id]);
    $outside = ($this->op)('depot.transfer.load', ['packageBarcode' => 'B-3']);
    ($this->op)('depot.transfer.package', ['packageBarcode' => 'B-1', 'present' => true]);
    $empty = ($this->op)('depot.transfer.ship', []);
    $first = $this->id;
    $this->id = (string) Str::ulid();
    ($this->op)('depot.transfer.create', ['toDepotId' => $this->to->id]);
    $twice = ($this->op)('depot.transfer.package', ['packageBarcode' => 'B-1', 'present' => true]);
    $this->id = (string) Str::ulid();
    $same = ($this->op)('depot.transfer.create', ['toDepotId' => $this->from->id]);

    expect($outside['code'])->toBe('invalid')->and(DepotTransferPackage::where('depot_transfer_id', $first)->pluck('package_id')->count())->toBe(1)
        ->and($empty['code'])->toBe('invalid')->and($twice['code'])->toBe('invalid')->and($same['code'])->toBe('invalid');
});

it('annule avant l’expédition, puis refuse l’expédition ; l’agent d’un autre dépôt ne touche pas au transfert ; sans droit : refusé', function (): void {
    ($this->prepare)();
    $cancelled = ($this->op)('depot.transfer.cancel', ['reason' => 'Camion indisponible']);
    $ship = ($this->op)('depot.transfer.ship', []);
    $stranger = ($this->op)('depot.transfer.load', ['packageBarcode' => 'B-2'], 'arrivee@depot.test');
    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'depot_transfers.manage')->value('id'))->delete();
    $forbidden = ($this->op)('depot.transfer.load', ['packageBarcode' => 'B-2']);

    expect($cancelled['data']['status'])->toBe('cancelled')->and($ship['code'])->toBe('invalid')
        ->and($stranger['code'])->toBe('not_found')->and($forbidden['code'])->toBe('forbidden')
        ->and(($this->here)($this->from))->toBe(['B-1', 'B-2', 'B-3'])->and(Reception::where('depot_id', $this->to->id)->count())->toBe(0);
});
