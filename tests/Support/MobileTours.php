<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;

/**
 * Des tournées de dépôt pour l'application : une tournée planifiée du jour,
 * et des services de commande planifiés sur ses arrêts avec leurs colis.
 */
final class MobileTours
{
    /**
     * @param  array<string, mixed>  $attributes
     */
    public static function tour(Depot $depot, string $number, array $attributes = []): Tour
    {
        return Tour::factory()->forAgency($depot->agency)->create([
            'depot_id' => $depot->id, 'tour_number' => $number, 'tour_date' => now()->toDateString(), 'status' => TourStatus::PLANNED, ...$attributes,
        ]);
    }

    /**
     * Un service de la commande, portant ces colis, planifié sur un nouvel arrêt de la tournée.
     *
     * @param  list<Package>  $packages
     */
    public static function plan(Tour $tour, Order $order, array $packages, int $sequence = 1, bool $active = true): OrderService
    {
        $service = OrderService::factory()->create(['order_id' => $order->id]);
        foreach ($packages as $package) {
            OrderServicePackage::create(['order_service_id' => $service->id, 'package_id' => $package->id]);
        }
        $stop = TourStop::factory()->forTour($tour)->atSequence($sequence)->create();
        TourStopService::factory()->forStop($stop)->create(['order_service_id' => $service->id, 'is_active_assignment' => $active]);

        return $service;
    }
}
