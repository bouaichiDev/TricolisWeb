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
 * La tournée porte son retour au dépôt quand il est chargé avec elle. Côté
 * chauffeur, une ligne peut être replanifiée : chargée sur cette tournée, son
 * service n'y est plus ; `replanned: true`, et son arrêt est vide.
 */
final class TourRows
{
    /** Un arrêt inconnu : mêmes clés, l'appareil lit la même forme. */
    private const array NO_STOP = ['id' => null, 'sequence' => null, 'name' => null, 'city' => null];

    /**
     * @return array<string, mixed>
     */
    public static function tour(Tour $tour): array
    {
        return [
            'id' => $tour->id, 'number' => $tour->tour_number, 'date' => $tour->tour_date?->toDateString(), 'depotId' => $tour->depot_id,
            'plannedStartAt' => $tour->planned_start_at?->toIso8601String(), 'plannedEndAt' => $tour->planned_end_at?->toIso8601String(),
            'actualStartAt' => $tour->actual_start_at?->toIso8601String(), 'actualEndAt' => $tour->actual_end_at?->toIso8601String(),
            'status' => $tour->status->value, 'driver' => $tour->driver === null ? null : ['name' => $tour->driver->name],
            'vehicle' => $tour->vehicle === null ? null : ['registration' => $tour->vehicle->registration_number],
            'return' => self::tourReturn($tour),
        ];
    }

    /**
     * Le retour au dépôt de la tournée (fin du déchargement, clôture par le
     * dépôt), s'il est chargé avec elle et commencé ; sinon `null`.
     *
     * @return array{submittedAt: string|null, reconciledAt: string|null}|null
     */
    private static function tourReturn(Tour $tour): ?array
    {
        $return = $tour->relationLoaded('tourReturn') ? $tour->tourReturn : null;

        return $return === null ? null : [
            'submittedAt' => $return->submitted_at?->toIso8601String(), 'reconciledAt' => $return->reconciled_at?->toIso8601String(),
        ];
    }

    /**
     * @param  list<string>  $alsoOn  numéros des autres tournées à préparer où figure le même colis
     * @return array<string, mixed>
     */
    public static function line(OrderServicePackage $line, TourStopService $planned, ?string $locationCode, array $alsoOn): array
    {
        $stop = $planned->tourStop;

        return self::row($line, $planned->orderService, (string) $stop?->tour_id,
            ['id' => $stop?->id, 'sequence' => $stop?->sequence, 'name' => $stop?->address?->name, 'city' => $stop?->address?->city], $locationCode, $alsoOn, false);
    }

    /**
     * Une ligne chargée sur cette tournée dont le service n'y est plus planifié :
     * pas d'arrêt à montrer, le colis reste à décharger.
     *
     * @return array<string, mixed>
     */
    public static function replannedLine(OrderServicePackage $line, string $tourId, ?string $locationCode): array
    {
        return self::row($line, $line->orderService, $tourId, self::NO_STOP, $locationCode, [], true);
    }

    /**
     * @param  array<string, mixed>  $stop
     * @param  list<string>  $alsoOn
     * @return array<string, mixed>
     */
    private static function row(OrderServicePackage $line, mixed $service, string $tourId, array $stop, ?string $locationCode, array $alsoOn, bool $replanned): array
    {
        $package = $line->package;

        return [
            'id' => $line->id, 'tourId' => $tourId === '' ? null : $tourId, 'stop' => $stop,
            'service' => ['id' => $service?->id, 'number' => $service?->service_number, 'name' => $service?->service?->name],
            'order' => ['number' => $service?->order?->order_number, 'customer' => ['code' => $service?->order?->customer?->code, 'name' => $service?->order?->customer?->name]],
            'package' => [
                'id' => $package?->id, 'barcode' => $package?->barcode, 'reference' => $package?->reference, 'weight' => self::number($package?->weight),
                'length' => self::number($package?->length), 'width' => self::number($package?->width), 'height' => self::number($package?->height),
            ],
            'locationId' => $package?->current_stock_location_id, 'locationCode' => $locationCode,
            'preparation' => $line->status, 'alsoOn' => $alsoOn, 'updatedAt' => $line->updated_at?->toIso8601String(),
            'replanned' => $replanned, 'unloadCondition' => null, 'unloadReason' => null,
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
