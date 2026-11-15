<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Queries;

use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\PackageBarcode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Les retraits attendus à un dépôt : services d'un code « retrait » (`depot.pickup.service_codes`), d'une commande de
 * ce dépôt, sans issue posée, dont un colis au moins n'est pas encore remis. Chaque colis dit s'il est au stock du dépôt
 * (sinon il manquera), son emplacement et sa palette. Sans code réglé : aucune ligne. Servi à l'appareil (instantané)
 * et au back-office.
 */
final readonly class DepotPickupsDue
{
    public function __construct(private DepotStock $stock) {}

    /** @return list<array<string, mixed>> */
    public function rows(string $organizationId, string $depotId): array
    {
        $codes = (array) config('depot.pickup.service_codes');
        if ($codes === []) {
            return [];
        }
        $gone = array_values((array) config('mobile.depot.gone_statuses'));
        $final = [...(array) config('mobile.driver.service_final'), ...(array) config('mobile.driver.completion.settled_services'), 'cancelled'];
        $services = OrderService::with(['order:id,order_number,external_reference,customer_id,depot_id', 'order.customer:id,name', 'service:id,code,name', 'contacts'])
            ->whereHas('service', static fn (Builder $service) => $service->whereIn('code', $codes))
            ->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $organizationId)->where('depot_id', $depotId))
            ->whereNotIn('status', $final)
            ->whereHas('servicePackages', static fn (Builder $line) => $line->whereNotIn('status', $gone))
            ->orderBy('id')->limit(500)->get();
        $lines = OrderServicePackage::with('package:id,barcode,current_stock_location_id')->whereIn('order_service_id', $services->modelKeys())->orderBy('id')->get()->groupBy('order_service_id');
        $packageIds = $lines->flatten()->pluck('package_id')->unique()->values();
        $here = $this->stock->atDepot($organizationId, $depotId)->whereIn('id', $packageIds)->pluck('id')->flip();
        $locations = DB::table('stock_locations')->whereIn('id', $lines->flatten()->pluck('package.current_stock_location_id')->filter()->unique())->pluck('location_code', 'id');
        $pallets = DB::table('pallet_packages')->join('pallets', 'pallets.id', '=', 'pallet_packages.pallet_id')->where('pallets.status', 'active')
            ->whereIn('pallet_packages.package_id', $packageIds)->pluck('pallets.reference', 'pallet_packages.package_id');
        $aliases = PackageBarcode::whereIn('package_id', $packageIds)->where('status', PackageBarcode::ACTIVE)->get(['package_id', 'code'])->groupBy('package_id');

        return $services->map(static function (OrderService $service) use ($lines, $here, $locations, $pallets, $aliases, $gone): array {
            $contact = $service->contacts->sortByDesc('is_primary')->first();

            return [
                'id' => $service->id, 'orderId' => $service->order_id, 'orderNumber' => $service->order?->order_number,
                'externalReference' => $service->order?->external_reference, 'customerName' => $service->order?->customer?->name,
                'serviceName' => $service->service?->name, 'status' => $service->status?->value,
                'contactName' => $contact === null ? null : trim($contact->first_name_snapshot.' '.$contact->last_name_snapshot),
                'packages' => $lines->get($service->id, collect())->map(static fn (OrderServicePackage $line): array => [
                    'servicePackageId' => $line->id, 'packageId' => $line->package_id, 'barcode' => $line->package?->barcode,
                    'aliases' => $aliases->get($line->package_id, collect())->pluck('code')->all(), 'lineStatus' => $line->status,
                    'handedOver' => in_array($line->status, $gone, true), 'atDepot' => $here->has($line->package_id),
                    'locationCode' => $locations->get((string) $line->package?->current_stock_location_id), 'palletReference' => $pallets->get($line->package_id),
                ])->values()->all(),
            ];
        })->values()->all();
    }
}
