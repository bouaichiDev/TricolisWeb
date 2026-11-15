<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Stock\Models\StockLocation;

/**
 * La forme d'un colis et d'un emplacement du dépôt côté application : la même
 * au téléchargement, dans les changements et dans la réponse d'un rangement.
 * Le colis n'a pas de version : son emplacement fait foi (`locationId`).
 */
final class PackageRows
{
    /**
     * @return array<string, mixed>
     */
    public static function package(Package $package, ?Reception $reception, ?string $locationCode): array
    {
        $order = $package->order;

        return [
            'id' => $package->id, 'barcode' => $package->barcode, 'aliases' => $package->aliasCodes(), 'reference' => $package->reference,
            'description' => $package->description, 'quantity' => self::number($package->quantity),
            'weight' => self::number($package->weight), 'status' => $package->status,
            'packageType' => $package->packageType?->name, 'groupingType' => $package->groupingType?->name,
            'order' => ['id' => $order?->id, 'number' => $order?->order_number, 'customer' => ['code' => $order?->customer?->code, 'name' => $order?->customer?->name]],
            'reception' => $reception === null ? null : ['id' => $reception->id, 'displayNumber' => $reception->displayNumber()],
            'locationId' => $package->current_stock_location_id, 'locationCode' => $locationCode,
            'content' => $package->packageOrderLines->map(static fn (PackageOrderLine $line): array => [
                'name' => $line->orderLine?->name, 'articleCode' => $line->orderLine?->article_code, 'quantity' => self::number($line->quantity),
            ])->values()->all(),
            'updatedAt' => $package->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function location(StockLocation $location): array
    {
        return [
            'id' => $location->id, 'depotId' => $location->depot_id, 'code' => $location->location_code, 'barcode' => $location->barcode,
            'zone' => $location->zone_code, 'aisle' => $location->aisle, 'rack' => $location->rack, 'level' => $location->level,
            'status' => $location->status,
        ];
    }

    /** Une quantité décimale (« 1.000 ») rendue en nombre : 1, ou 1.5. */
    private static function number(mixed $value): int|float|null
    {
        if ($value === null) {
            return null;
        }
        $number = (float) $value;

        return floor($number) === $number ? (int) $number : $number;
    }
}
