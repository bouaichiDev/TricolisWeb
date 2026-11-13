<?php

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Orders\Models\Service;
use App\Modules\Packages\Models\Package;
use App\Modules\Planning\Actions\TourTotals;
use App\Modules\Tours\Actions\RecalculateTourTotals;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;

/**
 * Les deux entrées qui écrivent `tours.total_*` (planification, actions d'arrêt)
 * donnent le même résultat, et les ressources servent ce même calcul. Avant :
 * la livraison et son chargement auto, chacun copie de la commande, comptaient deux fois.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $agency = Agency::factory()->create(['organization_id' => $this->organization->id]);
    $depot = Depot::factory()->create(['agency_id' => $agency->id]);
    EntityAddress::create([
        'organization_id' => $this->organization->id, 'address_id' => Address::factory()->create()->id,
        'entity_type' => 'depot', 'entity_id' => $depot->id, 'address_type' => 'operations', 'is_default' => true,
    ]);
    $this->loading = Service::factory()->create(['organization_id' => $this->organization->id, 'code' => 'LOAD', 'default_duration_minutes' => 25]);
    $this->organization->forceFill(['settings' => ['planning' => ['autoCreateLoadingService' => true, 'loadingServiceCodes' => ['LOAD']]]])->save();
    $this->tour = Tour::factory()->forAgency($agency)->create(['status' => 'draft', 'depot_id' => $depot->id]);

    $this->order = Order::factory()->forOrganization($this->organization)->create(['agency_id' => $agency->id, 'weight' => 20, 'volume' => 0.75, 'package_count' => 2]);
    $delivery = OrderService::factory()->create([
        'order_id' => $this->order->id, 'address_id' => Address::factory()->create()->id, 'status' => 'ready_to_plan', 'sequence' => 1,
        'weight' => 20, 'volume' => 0.75, 'package_count' => 2,
    ]);
    foreach ([[12.5, 0.25], [7.5, 0.5]] as [$weight, $volume]) {
        $package = Package::factory()->forOrder($this->order)->create(['weight' => $weight, 'volume' => $volume]);
        OrderServicePackage::create(['order_service_id' => $delivery->id, 'package_id' => $package->id]);
    }
    $this->columns = fn (): array => $this->tour->fresh()->only(['total_weight', 'total_volume', 'total_packages']);
    $this->api = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);

    ($this->api)()->postJson("/api/v1/tours/{$this->tour->id}/plan", ['orderIds' => [$this->order->id]])->assertOk();
});

it('compte une fois la livraison et son chargement créé automatiquement', function (): void {
    $loading = OrderService::where('order_id', $this->order->id)->where('service_id', $this->loading->id)->firstOrFail();

    expect((float) $loading->weight)->toBe(20.0)
        ->and(TourStopService::where('order_service_id', $loading->id)->where('is_active_assignment', true)->exists())->toBeTrue()
        ->and(($this->columns)())->toBe(['total_weight' => '20.000', 'total_volume' => '0.7500', 'total_packages' => 2]);
});

it('planification et actions d’arrêt écrivent les mêmes totaux', function (): void {
    $planned = ($this->columns)();
    $assignment = TourStopService::whereHas('tourStop', fn ($stop) => $stop->where('tour_id', $this->tour->id))->firstOrFail();

    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}/stops/{$assignment->tour_stop_id}/services/{$assignment->id}", ['status' => 'planned'])->assertOk();
    $stopAction = ($this->columns)();
    app(TourTotals::class)->recalculate($this->tour->fresh());
    $planning = ($this->columns)();
    app(RecalculateTourTotals::class)->execute($this->tour->fresh());

    expect($stopAction)->toBe($planned)->and($planning)->toBe($planned)->and(($this->columns)())->toBe($planned);
});

it('la fiche et la liste servent le même calcul que les colonnes', function (): void {
    $expected = ['weightKg' => 20.0, 'weightComplete' => true, 'volumeM3' => 0.75, 'volumeComplete' => true, 'packageCount' => 2,
        'remaining' => ['weightKg' => 20.0, 'volumeM3' => 0.75, 'packages' => 2], 'frozen' => false];

    $detail = ($this->api)()->getJson("/api/v1/tours/{$this->tour->id}")->assertOk()->json('data');
    $row = collect(($this->api)()->getJson('/api/v1/tours?perPage=100')->assertOk()->json('data'))->firstWhere('id', $this->tour->id);

    foreach ([$detail, $row] as $tour) {
        // JSON : 20.0 revient 20, d'où `toEqual`.
        expect($tour['load'])->toEqual($expected)
            ->and((float) $tour['totalWeight'])->toEqual($tour['load']['weightKg'])
            ->and((float) $tour['totalVolume'])->toEqual($tour['load']['volumeM3'])
            ->and($tour['totalPackages'])->toBe($tour['load']['packageCount']);
    }
});

it('un colis sans mesure rend la charge incomplète partout', function (): void {
    Package::where('order_id', $this->order->id)->where('weight', 7.5)->update(['weight' => 0]);
    app(RecalculateTourTotals::class)->execute($this->tour->fresh());

    $detail = ($this->api)()->getJson("/api/v1/tours/{$this->tour->id}")->assertOk()->json('data');

    expect($detail['load'])->toMatchArray(['weightKg' => 12.5, 'weightComplete' => false, 'volumeComplete' => true])
        ->and((float) $detail['totalWeight'])->toBe(12.5);
});
