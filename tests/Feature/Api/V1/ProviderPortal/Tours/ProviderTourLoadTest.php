<?php

use App\Http\Resources\Api\V1\Tours\TourDetailResource;
use App\Modules\Orders\Models\Order;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Actions\RecalculateTourTotals;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use Database\Seeders\DemoProviderPortalSeeder;
use Tests\Support\MobileTours;
use Tests\Support\ProviderPortal;

/**
 * Le portail fournisseur sert la charge du même calcul que le back-office
 * (`TourLoad`) : mêmes totaux, même complétude, palette et cartons comptés une fois.
 */
beforeEach(function (): void {
    $this->seed();
    $this->seed(DemoProviderPortalSeeder::class);
    $alpha = ProviderPortal::provider('transports-alpha');
    $org = $alpha->organization;
    $this->tour = Tour::factory()->forOrganization($org)->create([
        'provider_id' => $alpha->id, 'status' => TourStatus::CONFIRMED, 'tour_number' => 'T-LOAD-1', 'tour_date' => '2026-11-03',
        'planned_start_at' => '2026-11-03 07:00:00', 'planned_end_at' => '2026-11-03 12:00:00',
    ]);
    $order = Order::factory()->create(['organization_id' => $org->id]);
    $pallet = Package::factory()->forOrder($order)->create(['weight' => 300, 'volume' => 1.2]);
    $carton = Package::factory()->childOf($pallet)->create(['weight' => 25, 'volume' => 0.1]);
    $loose = Package::factory()->forOrder($order)->create(['weight' => 0, 'volume' => 0.3]);
    MobileTours::plan($this->tour, $order, [$pallet, $carton, $loose], 1);
    MobileTours::plan($this->tour, $order, [$pallet], 2);
    TourStopService::whereHas('tourStop', fn ($stop) => $stop->where('tour_id', $this->tour->id))->update(['confirmed_at' => now()]);
    app(RecalculateTourTotals::class)->execute($this->tour);
    $this->headers = ProviderPortal::headers('admin@transports-alpha.test');
});

it('le détail et la liste du portail servent la même charge que le back-office', function (): void {
    $expected = ['weightKg' => 300.0, 'weightComplete' => false, 'volumeM3' => 1.5, 'volumeComplete' => true, 'packageCount' => 2,
        'remaining' => ['weightKg' => 300.0, 'volumeM3' => 1.5, 'packages' => 2], 'frozen' => false];

    $detail = $this->withHeaders($this->headers)->getJson("/api/v1/provider/tours/{$this->tour->id}")->assertOk()->json('data');
    $row = collect($this->withHeaders($this->headers)->getJson('/api/v1/provider/tours?perPage=100')->assertOk()->json('data'))->firstWhere('id', $this->tour->id);
    $backOffice = (new TourDetailResource($this->tour->fresh()))->resolve();

    foreach ([$detail, $row] as $tour) {
        expect($tour['load'])->toEqual($expected)
            ->and($tour['totals'])->toMatchArray(['weight' => '300.000', 'volume' => '1.5000', 'packages' => 2]);
    }
    expect($backOffice['load'])->toEqual($expected)->and($backOffice['totalWeight'])->toBe('300.000');
});
