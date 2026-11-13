<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Orders\Models\Service;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use App\Modules\Tours\Services\TourLoad;
use Illuminate\Support\Facades\DB;
use Tests\Support\MobileTours;

/**
 * La charge d'une tournée (`TourLoad`) : colis distincts portés par ses services
 * actifs, sans compter deux fois un colis ni un carton dans sa palette.
 */
beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->agency = Agency::factory()->create(['organization_id' => $this->organization->id]);
    $this->tour = Tour::factory()->forAgency($this->agency)->create();
    $this->order = fn (): Order => Order::factory()->forOrganization($this->organization)->create();
    $this->package = fn (Order $order, ?float $weight, ?float $volume, ?Package $parent = null): Package => Package::factory()->forOrder($order)
        ->create(['weight' => $weight ?? 0, 'volume' => $volume ?? 0, 'parent_package_id' => $parent?->id]);
    $this->load = fn () => app(TourLoad::class)->of($this->tour);
    /** Un service sans colis, au contenu déclaré, planifié sur un nouvel arrêt. */
    $this->pure = function (Order $order, array $attributes): OrderService {
        $service = OrderService::factory()->create(['order_id' => $order->id, ...$attributes]);
        $stop = TourStop::factory()->forTour($this->tour)->atSequence(TourStop::where('tour_id', $this->tour->id)->count() + 1)->create();
        TourStopService::factory()->forStop($stop)->create(['order_service_id' => $service->id, 'is_active_assignment' => true]);

        return $service;
    };
});

it('compte une fois un colis servi par deux services de la tournée', function (): void {
    $order = ($this->order)();
    $a = ($this->package)($order, 10, 1);
    $b = ($this->package)($order, 20, 2);
    MobileTours::plan($this->tour, $order, [$a, $b], 1);
    MobileTours::plan($this->tour, $order, [$a], 2);

    expect(($this->load)())->weight->toBe(30.0)->volume->toBe(3.0)->packages->toBe(2)->weightComplete->toBeTrue();
});

it('ne compte pas un carton dont la palette est aussi portée', function (): void {
    $order = ($this->order)();
    $pallet = ($this->package)($order, 400, 2);
    $carton = ($this->package)($order, 15, 0.5, $pallet);
    MobileTours::plan($this->tour, $order, [$pallet, $carton]);

    expect(($this->load)())->weight->toBe(400.0)->volume->toBe(2.0)->packages->toBe(1);
});

it('compte un carton seul, sans sa palette', function (): void {
    $order = ($this->order)();
    $pallet = ($this->package)($order, 400, 2);
    $grand = ($this->package)($order, 0, 0);
    $pallet->update(['parent_package_id' => $grand->id]);
    $carton = ($this->package)($order, 15, 0.5, $pallet);
    MobileTours::plan($this->tour, $order, [$carton]);

    expect(($this->load)())->weight->toBe(15.0)->volume->toBe(0.5)->packages->toBe(1);
});

it('additionne deux commandes de la tournée', function (): void {
    [$first, $second] = [($this->order)(), ($this->order)()];
    MobileTours::plan($this->tour, $first, [($this->package)($first, 12.5, 0.25)], 1);
    MobileTours::plan($this->tour, $second, [($this->package)($second, 7.5, 0.5), ($this->package)($second, 5, 0.25)], 2);

    expect(($this->load)())->weight->toBe(25.0)->volume->toBe(1.0)->packages->toBe(3);
});

it('ignore les affectations inactives et les colis non liés au service planifié', function (): void {
    $order = ($this->order)();
    MobileTours::plan($this->tour, $order, [($this->package)($order, 10, 1)], 1);
    ($this->package)($order, 999, 99);
    MobileTours::plan($this->tour, $order, [($this->package)($order, 50, 5)], 2, false);

    expect(($this->load)())->weight->toBe(10.0)->packages->toBe(1);
});

it('un service sans colis compte son contenu déclaré, jamais en plus de ses colis', function (): void {
    $order = ($this->order)();
    MobileTours::plan($this->tour, $order, [($this->package)($order, 10, 1)])->update(['weight' => 500, 'volume' => 50, 'package_count' => 9]);
    ($this->pure)(($this->order)(), ['weight' => 80, 'volume' => 1.5, 'package_count' => 2]);
    ($this->pure)(($this->order)(), ['weight' => 0, 'volume' => 0, 'package_count' => 0]);

    expect(($this->load)())->weight->toBe(90.0)->volume->toBe(2.5)->packages->toBe(3)->weightComplete->toBeTrue();
});

it('ne compte pas le contenu recopié d’un chargement à côté de sa livraison', function (): void {
    Service::factory()->create(['organization_id' => $this->organization->id, 'code' => 'LOAD']);
    $this->organization->forceFill(['settings' => ['planning' => ['loadingServiceCodes' => ['LOAD']]]])->save();
    $loadId = Service::where('code', 'LOAD')->where('organization_id', $this->organization->id)->value('id');
    $order = ($this->order)();
    ($this->pure)($order, ['weight' => 60, 'volume' => 1, 'package_count' => 3]);
    ($this->pure)($order, ['service_id' => $loadId, 'weight' => 60, 'volume' => 1, 'package_count' => 3]);

    expect(($this->load)())->weight->toBe(60.0)->packages->toBe(3);

    // Livraison sans colis lié, chargement portant les colis de la commande : les mêmes marchandises.
    $other = ($this->order)();
    MobileTours::plan($this->tour, $other, [($this->package)($other, 8, 0.5)], 9)->update(['service_id' => $loadId]);
    ($this->pure)($other, ['weight' => 8, 'volume' => 0.5, 'package_count' => 1]);

    expect(($this->load)())->weight->toBe(68.0)->packages->toBe(4);
});

it('signale un total incomplet : un colis sans mesure en fait un minimum', function (): void {
    $order = ($this->order)();
    MobileTours::plan($this->tour, $order, [($this->package)($order, 12, 1), ($this->package)($order, null, 1)]);

    expect(($this->load)())->weight->toBe(12.0)->weightComplete->toBeFalse()->volume->toBe(2.0)->volumeComplete->toBeTrue()
        ->and(app(TourLoad::class)->shown($this->tour))->toMatchArray(['weightKg' => 12.0, 'weightComplete' => false, 'packageCount' => 2]);
});

it('donne la charge restante après livraison et déchargement', function (): void {
    $order = ($this->order)();
    [$delivered, $unloaded, $refused, $returned] = [($this->package)($order, 10, 1), ($this->package)($order, 20, 1), ($this->package)($order, 30, 1), ($this->package)($order, 40, 1)];
    $service = MobileTours::plan($this->tour, $order, [$delivered, $unloaded, $refused, $returned]);
    foreach ([[$delivered, 'delivered'], [$unloaded, 'unloaded'], [$refused, 'refused'], [$returned, 'returned']] as [$package, $status]) {
        OrderServicePackage::where('order_service_id', $service->id)->where('package_id', $package->id)->update(['status' => $status]);
    }
    // Le même colis, encore « chargé » sur une autre ligne (chargement) : livré, il n'est plus à bord.
    MobileTours::plan($this->tour, $order, [$delivered], 2);
    OrderServicePackage::where('package_id', $delivered->id)->where('order_service_id', '!=', $service->id)->update(['status' => 'loaded']);

    expect(($this->load)())->weight->toBe(100.0)->packages->toBe(4)
        ->remainingWeight->toBe(30.0)->remainingVolume->toBe(1.0)->remainingPackages->toBe(1)
        ->and(app(TourLoad::class)->shown($this->tour)['remaining'])->toBe(['weightKg' => 30.0, 'volumeM3' => 1.0, 'packages' => 1]);
});

it('figée pendant une composition : les colonnes, complétude inconnue', function (): void {
    $order = ($this->order)();
    MobileTours::plan($this->tour, $order, [($this->package)($order, 10, 1)]);
    $this->tour->forceFill(['locked_by' => authUser()->id, 'total_weight' => 7, 'total_volume' => 0, 'total_packages' => 5])->save();

    expect(app(TourLoad::class)->shown($this->tour))->toMatchArray(['weightKg' => 7.0, 'weightComplete' => null, 'volumeM3' => null, 'packageCount' => 5, 'frozen' => true])
        ->and(app(TourLoad::class)->shown($this->tour, null, true))->toMatchArray(['weightKg' => 10.0, 'frozen' => false]);
});

it('calcule une page de tournées en un nombre fixe de requêtes', function (): void {
    $tours = collect(range(1, 5))->map(function (): Tour {
        $tour = Tour::factory()->forAgency($this->agency)->create();
        $order = ($this->order)();
        MobileTours::plan($tour, $order, [($this->package)($order, 1, 1)]);

        return $tour;
    });
    DB::enableQueryLog();
    $loads = app(TourLoad::class)->forTours($tours);

    expect(count(DB::getQueryLog()))->toBeLessThanOrEqual(6)
        ->and(collect($loads)->map->weight->all())->toBe(array_fill_keys($tours->pluck('id')->all(), 1.0));
});
