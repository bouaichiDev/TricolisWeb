<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Models\TourPreparation;
use Illuminate\Support\Str;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Tableau de bord du dépôt : chaque KPI suit sa règle (docs/depot/palettes-emplacements-dashboard.md §2), un colis
 * n'est compté qu'une fois par compteur, un autre dépôt ne s'y mêle jamais, la période borne les flux seulement.
 */
beforeEach(function (): void {
    $this->seed();
    config(['depot.dashboard.cache_seconds' => 0]);
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->open = Receptions::reception($customer, $this->depot, 'R-OUVERTE', ['B-1', 'B-2', 'B-3', 'B-4']);
    $this->waiting = Receptions::reception($customer, $this->depot, 'R-ATTENDUE', ['W-1', 'W-2']);
    $this->foreign = Receptions::reception($customer, Depot::factory()->forAgency($this->depot->agency)->create(), 'R-AILLEURS', ['F-1']);
    $this->check = fn (string $code, string $presence, string $condition) => ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', $code))
        ->update(['presence' => $presence, 'condition' => $condition, 'status' => 'checked', 'checked_at' => now()]);
    $this->open->update(['status' => 'in_progress']);
    ($this->check)('B-1', 'received', 'intact');
    ($this->check)('B-2', 'received', 'refused');
    ($this->check)('B-3', 'missing', 'unknown');
    ($this->check)('F-1', 'received', 'intact');
    $location = StockLocation::create(['depot_id' => $this->depot->id, 'location_code' => 'A-01', 'barcode' => 'A-01', 'status' => 'active']);
    Pallet::create(['id' => $id = (string) Str::ulid(), 'organization_id' => $this->org->id, 'depot_id' => $this->depot->id, 'reference' => Pallet::referenceFor($id), 'status' => 'active']);
    Pallet::create(['id' => $id2 = (string) Str::ulid(), 'organization_id' => $this->org->id, 'depot_id' => $this->depot->id, 'reference' => Pallet::referenceFor($id2), 'status' => 'active', 'stock_location_id' => $location->id]);
    $this->tour = MobileTours::tour($this->depot, 'T-JOUR');
    MobileTours::plan($this->tour, Package::where('barcode', 'B-1')->sole()->order, [Package::where('barcode', 'B-1')->sole(), Package::where('barcode', 'B-4')->sole()]);
    $this->get = fn (string $query = '') => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->getJson("/api/v1/mobile/depots/{$this->depot->id}/dashboard{$query}");
});

it('compte réceptions, stock, préparation et expédition du seul dépôt, chaque colis une fois', function (): void {
    $data = ($this->get)()->assertOk()->json('data');

    expect($data['receptions'])->toMatchArray([
        'expectedPackages' => 2, 'packagesToCheck' => 1, 'waiting' => 1, 'inProgress' => 1,
        'receivedPackages' => 1, 'refusedPackages' => 1, 'missingPackages' => 1, 'refusedInOpenReceptions' => 1,
    ])->and($data['storage'])->toMatchArray(['packagesInStock' => 1, 'packagesUnplaced' => 1, 'packagesPlaced' => 0, 'pallets' => 2, 'palletsUnplaced' => 1])
        ->and($data['preparation'])->toMatchArray(['packagesToPrepare' => 2, 'packagesPrepared' => 0, 'toursInPreparation' => 1, 'finishedComplete' => 0])
        ->and($data['shipping'])->toMatchArray(['loadingWaiting' => 1, 'loadingDone' => 0, 'departures' => 0])
        ->and($data['computedAt'])->not->toBeNull()
        ->and(array_column($data['alerts'], 'code'))->toContain('refused_to_handle', 'unplaced_packages', 'unplaced_pallets');
});

it('sépare préparation terminée avec reste, préparation complète et chargement', function (): void {
    TourPreparation::create(['organization_id' => $this->org->id, 'tour_id' => $this->tour->id, 'remaining_count' => 1, 'finished_at' => now()]);
    OrderServicePackage::where('package_id', Package::where('barcode', 'B-1')->value('id'))->update(['status' => 'loaded']);

    $data = ($this->get)()->json('data');

    expect($data['preparation'])->toMatchArray(['toursInPreparation' => 0, 'finishedWithRemaining' => 1, 'packagesToPrepare' => 1, 'packagesPrepared' => 1])
        ->and($data['shipping'])->toMatchArray(['loadingWaiting' => 0, 'loadingInProgress' => 1, 'loadingDone' => 0])
        ->and(array_column($data['alerts'], 'code'))->toContain('incomplete_preparations');
});

it('borne les flux à la période, pas l’état actuel', function (): void {
    $this->travel(2)->days();

    $data = ($this->get)('?period=yesterday')->assertOk()->json('data');

    expect($data['receptions']['receivedPackages'])->toBe(0)->and($data['storage']['pallets'])->toBe(2)
        ->and(($this->get)('?period=7d')->json('data.receptions.receivedPackages'))->toBe(1);
});

it('cache un dépôt non servi au compte et refuse une période invalide', function (): void {
    $other = Depot::factory()->forAgency($this->depot->agency)->create();

    $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->getJson("/api/v1/mobile/depots/{$other->id}/dashboard")->assertNotFound();
    ($this->get)('?period=custom&from=2026-11-15&to=2026-10-01')->assertUnprocessable();
});
