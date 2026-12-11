<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\Mobile\Dashboard\FlowStats;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Orders\Models\Service;
use App\Modules\Packages\Models\Package;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/** Les compteurs des flux au tableau de bord du dépôt (objectif 9) : état actuel, sans rien inventer. */
it('compte retraits attendus, transferts à expédier et à recevoir, inventaires en cours et à décider', function (): void {
    $this->seed();
    $org = authOrganization();
    [, $depot] = MobileUsers::depotAgent($org);
    $other = Depot::factory()->forAgency($depot->agency)->create();
    $customer = Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea']);
    $reception = Receptions::reception($customer, $depot, '45879', ['B-1']);
    $stats = app(FlowStats::class);

    expect($stats->counts($org->id, $depot->id))->toBe(['unknown' => 0, 'pickups' => 0, 'transfersToShip' => 0, 'transfersToReceive' => 0, 'inventories' => 0, 'inventoryGaps' => 0]);

    config(['depot.pickup.service_codes' => ['RETRAIT']]);
    $service = OrderService::factory()->create(['order_id' => Package::where('barcode', 'B-1')->value('order_id'), 'status' => 'planned',
        'service_id' => Service::factory()->create(['organization_id' => $org->id, 'code' => 'RETRAIT'])->id]);
    OrderServicePackage::create(['order_service_id' => $service->id, 'package_id' => Package::where('barcode', 'B-1')->value('id'), 'status' => 'pending']);
    $transfer = fn (string $from, string $to, string $status) => DepotTransfer::create(['id' => $id = (string) Str::ulid(), 'organization_id' => $org->id,
        'reference' => DepotTransfer::referenceFor($id), 'from_depot_id' => $from, 'to_depot_id' => $to, 'status' => $status]);
    $transfer($depot->id, $other->id, DepotTransfer::PREPARING);
    $incoming = $transfer($other->id, $depot->id, DepotTransfer::SHIPPED);
    DB::table('depot_transfer_receptions')->insert(['depot_transfer_id' => $incoming->id, 'reception_id' => $reception->id]);
    foreach ([PackageInventory::OPEN, PackageInventory::SUBMITTED, PackageInventory::VALIDATED] as $status) {
        PackageInventory::create(['id' => $id = (string) Str::ulid(), 'organization_id' => $org->id, 'depot_id' => $depot->id, 'reference' => PackageInventory::referenceFor($id),
            'scope' => 'depot', 'status' => $status, 'started_at' => now()]);
    }

    expect($stats->counts($org->id, $depot->id))->toBe(['unknown' => 0, 'pickups' => 1, 'transfersToShip' => 1, 'transfersToReceive' => 1, 'inventories' => 1, 'inventoryGaps' => 1]);
});
