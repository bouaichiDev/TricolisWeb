<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;

/**
 * La forme d'une tournée à préparer et de ses lignes côté application : une
 * ligne par colis d'un service actif de la tournée (`OrderServicePackage`),
 * avec son arrêt, sa commande, son emplacement et son état de préparation.
 */
final class TourRows
{
    /**
     * @return array<string, mixed>
     */
    public static function tour(Tour $tour): array
    {
        return [
            'id' => $tour->id, 'number' => $tour->tour_number, 'date' => $tour->tour_date?->toDateString(), 'depotId' => $tour->depot_id,
            'plannedStartAt' => $tour->planned_start_at?->toIso8601String(), 'plannedEndAt' => $tour->planned_end_at?->toIso8601String(),
            'actualStartAt' => $tour->actual_start_at?->toIso8601String(),
            'status' => $tour->status->value, 'driver' => $tour->driver === null ? null : ['name' => $tour->driver->name],
            'vehicle' => $tour->vehicle === null ? null : ['registration' => $tour->vehicle->registration_number],
        ];
    }

    /**
     * @param  list<string>  $alsoOn  numéros des autres tournées à préparer où figure le même colis
     * @return array<string, mixed>
     */
    public static function line(OrderServicePackage $line, TourStopService $planned, ?string $locationCode, array $alsoOn): array
    {
        $stop = $planned->tourStop;
        $service = $planned->orderService;
        $package = $line->package;

        return [
            'id' => $line->id, 'tourId' => $stop?->tour_id,
            'stop' => ['id' => $stop?->id, 'sequence' => $stop?->sequence, 'name' => $stop?->address?->name, 'city' => $stop?->address?->city],
            'service' => ['id' => $service?->id, 'number' => $service?->service_number, 'name' => $service?->service?->name],
            'order' => ['number' => $service?->order?->order_number, 'customer' => ['code' => $service?->order?->customer?->code, 'name' => $service?->order?->customer?->name]],
            'package' => [
                'id' => $package?->id, 'barcode' => $package?->barcode, 'reference' => $package?->reference, 'weight' => self::number($package?->weight),
                'length' => self::number($package?->length), 'width' => self::number($package?->width), 'height' => self::number($package?->height),
            ],
            'locationId' => $package?->current_stock_location_id, 'locationCode' => $locationCode,
            'preparation' => $line->status, 'alsoOn' => $alsoOn, 'updatedAt' => $line->updated_at?->toIso8601String(),
        ];
    }

    private static function number(mixed $value): int|float|null
    {
        if ($value === null) {
            return null;
        }
        $number = (float) $value;

        return floor($number) === $number ? (int) $number : $number;
    }
}
