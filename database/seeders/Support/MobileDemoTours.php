<?php

declare(strict_types=1);

namespace Database\Seeders\Support;

use App\Modules\Addresses\Models\Address;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;

/**
 * Les tournées de la démonstration mobile, du jour et planifiées à leur création. Rejouer le semis un autre jour
 * ramène à aujourd'hui une tournée pas encore partie ; ses arrêts, ses services et ses lignes ne bougent plus.
 */
final readonly class MobileDemoTours
{
    /** @var array<string, string> code du catalogue => identifiant */
    private array $services;

    public function __construct(private Organization $organization, private MobileDemoAccounts $accounts)
    {
        $this->services = app(SwissCatalogue::class)->services($organization);
    }

    public function tour(string $number, ?string $driverId): Tour
    {
        $today = now()->toDateString();
        $tour = Tour::firstOrCreate(['organization_id' => $this->organization->id, 'tour_number' => $number], [
            'agency_id' => $this->accounts->agency->id, 'depot_id' => $this->accounts->depot->id, 'driver_id' => $driverId,
            'tour_date' => $today, 'status' => TourStatus::PLANNED,
            'planned_start_at' => "{$today} 08:00:00", 'planned_end_at' => "{$today} 17:30:00", 'distance_meters' => 48_500,
        ]);

        if ($tour->actual_start_at === null && $tour->tour_date?->toDateString() !== $today) {
            $tour->update(['tour_date' => $today]);
        }

        return $tour;
    }

    /**
     * Un arrêt de la tournée et son service, chronométré (il a une durée prévue), qui porte ces colis.
     *
     * @param  array<string, string>  $lines  code-barres => statut de préparation à la création
     * @return array<string, OrderServicePackage>
     */
    public function plan(Tour $tour, Order $order, array $lines, int $sequence, string $serviceCode = 'DELIVERY'): array
    {
        $address = Address::firstOrCreate(['code' => "DEMO-MOBILE-{$sequence}"], [...SwissAddressBook::at($sequence), 'name' => "Client démo {$sequence}"]);
        $service = OrderService::firstOrCreate(['order_id' => $order->id, 'service_number' => "{$tour->tour_number}-{$sequence}"], [
            'service_id' => $this->services[$serviceCode], 'address_id' => $address->id, 'sequence' => $sequence, 'requested_date' => now()->toDateString(),
            'quantity' => 1, 'unit' => 'commande', 'required_time_minutes' => 30, 'remaining_time_minutes' => 30, 'weight' => 0, 'volume' => 0,
            'package_count' => count($lines), 'customer_unit_price' => 0, 'customer_total_price' => 0, 'provider_unit_cost' => 0, 'provider_total_cost' => 0,
            'status' => OrderServiceStatus::PLANNED,
        ]);
        $stop = TourStop::firstOrCreate(['tour_id' => $tour->id, 'sequence' => $sequence], ['address_id' => $address->id, 'waiting_minutes' => 0, 'service_minutes' => 0, 'status' => TourStopStatus::PENDING]);
        TourStopService::firstOrCreate(['tour_stop_id' => $stop->id, 'order_service_id' => $service->id], ['sequence_within_stop' => 1, 'is_active_assignment' => true, 'status' => 'planned']);

        $rows = [];
        foreach ($lines as $barcode => $status) {
            $rows[$barcode] = OrderServicePackage::firstOrCreate(
                ['order_service_id' => $service->id, 'package_id' => Package::where('barcode', $barcode)->value('id')],
                ['status' => $status],
            );
        }

        return $rows;
    }

    /**
     * Un service d'encaissement ajouté après les autres à l'arrêt `$sequence` (déjà planifié), sans colis ni durée : il ne
     * se chronomètre pas et ne retient pas la fin de l'arrêt. Il porte ce qu'il faut encaisser, dans la devise de la commande.
     */
    public function collection(Tour $tour, Order $order, int $sequence, string $amount, string $beneficiary, string $reference): OrderService
    {
        $stop = TourStop::where('tour_id', $tour->id)->where('sequence', $sequence)->firstOrFail();
        $service = OrderService::firstOrCreate(['order_id' => $order->id, 'service_number' => "{$tour->tour_number}-{$sequence}-ENC"], [
            'service_id' => $this->services['ENCAISSEMENT'], 'address_id' => $stop->address_id, 'sequence' => (int) OrderService::where('order_id', $order->id)->max('sequence') + 1,
            'requested_date' => now()->toDateString(), 'quantity' => 1, 'unit' => 'commande', 'required_time_minutes' => 0, 'remaining_time_minutes' => 0,
            'weight' => 0, 'volume' => 0, 'package_count' => 0, 'customer_unit_price' => 0, 'customer_total_price' => 0, 'provider_unit_cost' => 0, 'provider_total_cost' => 0,
            'status' => OrderServiceStatus::PLANNED,
        ]);
        $within = (int) TourStopService::where('tour_stop_id', $stop->id)->where('order_service_id', '!=', $service->id)->max('sequence_within_stop') + 1;
        TourStopService::firstOrCreate(['tour_stop_id' => $stop->id, 'order_service_id' => $service->id], ['sequence_within_stop' => $within, 'is_active_assignment' => true, 'status' => 'planned']);
        OrderServiceCollection::firstOrCreate(['order_service_id' => $service->id], [
            'organization_id' => $this->organization->id, 'expected_amount' => $amount, 'currency_code' => $order->currency_code, 'beneficiary' => $beneficiary,
            'reference' => $reference, 'status' => (string) config('collections.statuses.pending'), 'created_by' => $this->accounts->agent->id,
        ]);

        return $service;
    }
}
