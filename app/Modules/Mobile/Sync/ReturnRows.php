<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Services\TourDeparture;
use Illuminate\Support\Collection;

/**
 * La forme d'un retour de tournée côté dépôt (`tourReturns`) : la tournée,
 * la déclaration du chauffeur, la clôture, et chaque colis attendu ou revenu
 * avec son état, le scan du chauffeur et la confirmation du dépôt. `closable`
 * dit si le dépôt peut clore maintenant (`TourDeparture::isClosable`) ; un colis
 * `missing` est non retrouvé à la clôture et attend toujours sa confirmation.
 */
final class ReturnRows
{
    /**
     * @param  Collection<int, OrderServicePackage>  $lines
     * @return array<string, mixed>
     */
    public static function tour(Tour $tour, Collection $lines): array
    {
        $return = $tour->tourReturn;
        $scans = $return === null ? collect() : $return->lines->keyBy('order_service_package_id');

        return [
            'id' => $tour->id, 'tourNumber' => $tour->tour_number, 'tourDate' => $tour->tour_date?->toDateString(), 'tourStatus' => $tour->status->value,
            'actualStartAt' => $tour->actual_start_at?->toIso8601String(), 'closable' => TourDeparture::isClosable($tour, $return),
            'driverName' => $tour->driver?->name, 'vehicle' => $tour->vehicle?->registration_number,
            'submittedAt' => $return?->submitted_at?->toIso8601String(), 'submissionReason' => $return?->submission_reason,
            'reconciledAt' => $return?->reconciled_at?->toIso8601String(), 'version' => $return?->version,
            'lines' => $lines->sortBy(static fn (OrderServicePackage $line): string => (string) $line->package?->barcode)
                ->map(static fn (OrderServicePackage $line): array => self::line($line, $scans->get($line->id), $return?->reconciled_at !== null))->values()->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function line(OrderServicePackage $line, ?TourReturnLine $scan, bool $reconciled): array
    {
        $order = $line->orderService?->order;
        $codes = ReturnCodes::all();

        return [
            'servicePackageId' => $line->id, 'packageId' => $line->package_id, 'barcode' => $line->package?->barcode, 'aliases' => $line->package?->aliasCodes() ?? [],
            'customer' => ['code' => $order?->customer?->code, 'name' => $order?->customer?->name], 'orderNumber' => $order?->order_number,
            'status' => $line->status,
            'missing' => $reconciled && $scan !== null && $scan->confirmed_at === null && in_array($line->status, [...$codes['returnable'], $codes['unloaded']], true),
            'unloadCondition' => $scan?->unload_condition, 'unloadReason' => $scan?->unload_reason, 'unloadedAt' => $scan?->unloaded_at?->toIso8601String(),
            'confirmedAt' => $scan?->confirmed_at?->toIso8601String(), 'confirmCondition' => $scan?->confirm_condition,
            'confirmReason' => $scan?->confirm_reason, 'locationCode' => $scan?->stockLocation?->location_code,
        ];
    }
}
