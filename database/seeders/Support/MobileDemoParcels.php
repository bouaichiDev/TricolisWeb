<?php

declare(strict_types=1);

namespace Database\Seeders\Support;

use App\Modules\Customers\Models\Customer;
use App\Modules\Orders\Enums\OrderSource;
use App\Modules\Orders\Enums\OrderStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;

/**
 * Le client IKEA de la démonstration mobile, ses commandes, leurs colis et leurs réceptions. Le dépôt ne crée jamais
 * ces objets : ils existent avant lui, il ne fait que les constater (`IKEA-45879` : code client + numéro externe).
 */
final readonly class MobileDemoParcels
{
    private Customer $customer;

    public function __construct(private Organization $organization, private MobileDemoAccounts $accounts)
    {
        $this->customer = Customer::firstOrCreate(['organization_id' => $organization->id, 'code' => 'ikea'], ['name' => 'IKEA', 'status' => 'active']);
    }

    public function order(string $number): Order
    {
        return Order::firstOrCreate(['organization_id' => $this->organization->id, 'order_number' => $number], [
            'customer_id' => $this->customer->id, 'agency_id' => $this->accounts->agency->id, 'depot_id' => $this->accounts->depot->id,
            'order_date' => now(), 'source' => OrderSource::INTERNAL, 'currency_code' => 'CHF', 'status' => OrderStatus::CONFIRMED, 'created_by' => $this->accounts->agent->id,
        ]);
    }

    /**
     * @param  list<string>  $barcodes
     * @return array<string, Package>
     */
    public function packages(Order $order, array $barcodes): array
    {
        $packages = [];
        foreach ($barcodes as $barcode) {
            $packages[$barcode] = Package::firstOrCreate(['barcode' => $barcode], ['order_id' => $order->id, 'quantity' => 1, 'status' => 'draft', 'weight' => 6 + 3.5 * count($packages), 'volume' => 0.08 + 0.04 * count($packages)]);
        }

        return $packages;
    }

    /** @param  array<string, Package>  $packages */
    public function reception(Order $order, string $number, array $packages): void
    {
        $reception = Reception::firstOrCreate(
            ['organization_id' => $order->organization_id, 'customer_id' => $this->customer->id, 'depot_id' => $this->accounts->depot->id, 'external_number' => $number],
            ['status' => 'expected'],
        );

        foreach ($packages as $package) {
            ReceptionPackage::firstOrCreate(['reception_id' => $reception->id, 'package_id' => $package->id]);
        }
    }

    /** Un article alloué au colis : c'est lui que le compte rendu d'une prestation détaille. */
    public function article(Order $order, Package $package, string $code, string $name, int $quantity): void
    {
        $line = OrderLine::firstOrCreate(['order_id' => $order->id, 'article_code' => $code], ['name' => $name, 'quantity' => $quantity, 'status' => 'active']);

        PackageOrderLine::firstOrCreate(['package_id' => $package->id, 'order_line_id' => $line->id], ['quantity' => $quantity]);
    }
}
