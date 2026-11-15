<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\TourDeparture;
use DateTimeImmutable;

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

    /** Les colonnes d'une ligne, sur la jointure de `DepotTours::lines`. */
    public const array LINE_COLUMNS = [
        'line.id as line_id', 'line.status as line_status', 'line.updated_at as line_updated_at', 'line.package_id',
        'stop.id as stop_id', 'stop.sequence as stop_sequence', 'stop.tour_id', 'tour.depot_id as tour_depot_id', 'address.name as stop_name', 'address.city as stop_city',
        'service.id as service_id', 'service.service_number', 'catalog.name as service_name', 'parcel_order.order_number', 'customer.code as customer_code', 'customer.name as customer_name',
        'package.barcode', 'package.reference', 'package.weight', 'package.length', 'package.width', 'package.height',
        'package.current_stock_location_id as location_id', 'location.location_code', 'location.depot_id as location_depot_id',
    ];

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
            'preparation' => self::preparation($tour),
        ];
    }

    /**
     * La fin de préparation (écart 9), si elle est chargée et faite : quand, à quel quai, avec quel reste.
     *
     * @return array{finishedAt: string|null, remaining: int, dock: array{id: string, code: string, name: string}|null}|null
     */
    private static function preparation(Tour $tour): ?array
    {
        $preparation = $tour->relationLoaded('preparation') ? $tour->preparation : null;

        return $preparation === null ? null : [
            'finishedAt' => $preparation->finished_at?->toIso8601String(), 'remaining' => $preparation->remaining_count,
            'dock' => $preparation->dock === null ? null : ['id' => $preparation->dock->id, 'code' => $preparation->dock->code, 'name' => $preparation->dock->name],
        ];
    }

    /**
     * Le retour au dépôt de la tournée (fin du déchargement, clôture par le
     * dépôt), s'il est chargé avec elle et commencé ; sinon `null`. Les seules restitutions
     * d'un ancien chauffeur ne le commencent pas pour le chauffeur courant.
     *
     * @return array{submittedAt: string|null, reconciledAt: string|null}|null
     */
    private static function tourReturn(Tour $tour): ?array
    {
        $return = $tour->relationLoaded('tourReturn') ? $tour->tourReturn : null;

        return $return === null || TourDeparture::restitutionsOnly($tour, $return) ? null : [
            'submittedAt' => $return->submitted_at?->toIso8601String(), 'reconciledAt' => $return->reconciled_at?->toIso8601String(),
        ];
    }

    /**
     * Une ligne d'un service actif, lue sur la jointure de `DepotTours::lines` (`LINE_COLUMNS`).
     *
     * @param  list<string>  $alsoOn  numéros des autres tournées à préparer où figure le même colis
     * @return array<string, mixed>
     */
    public static function line(object $row, array $alsoOn): array
    {
        $code = $row->location_depot_id !== null && $row->location_depot_id === $row->tour_depot_id ? $row->location_code : null;

        return self::row($row, ['id' => $row->stop_id, 'sequence' => $row->stop_sequence, 'name' => $row->stop_name, 'city' => $row->stop_city], $code, $alsoOn, false);
    }

    /**
     * Une ligne chargée sur cette tournée dont le service n'y est plus planifié :
     * pas d'arrêt à montrer, le colis reste à décharger.
     *
     * @return array<string, mixed>
     */
    public static function replannedLine(OrderServicePackage $line, string $tourId, ?string $locationCode): array
    {
        $service = $line->orderService;
        $package = $line->package;

        return self::row((object) [
            'line_id' => $line->id, 'tour_id' => $tourId, 'service_id' => $service?->id, 'service_number' => $service?->service_number, 'service_name' => $service?->service?->name,
            'order_number' => $service?->order?->order_number, 'customer_code' => $service?->order?->customer?->code, 'customer_name' => $service?->order?->customer?->name,
            'package_id' => $package?->id, 'barcode' => $package?->barcode, 'reference' => $package?->reference, 'weight' => $package?->weight, 'length' => $package?->length,
            'width' => $package?->width, 'height' => $package?->height, 'location_id' => $package?->current_stock_location_id, 'line_status' => $line->status,
            'line_updated_at' => $line->updated_at?->format('Y-m-d H:i:s'),
        ], self::NO_STOP, $locationCode, [], true);
    }

    /**
     * @param  array<string, mixed>  $stop
     * @param  list<string>  $alsoOn
     * @return array<string, mixed>
     */
    private static function row(object $row, array $stop, ?string $locationCode, array $alsoOn, bool $replanned): array
    {
        return [
            'id' => $row->line_id, 'tourId' => $row->tour_id === '' ? null : $row->tour_id, 'stop' => $stop,
            'service' => ['id' => $row->service_id, 'number' => $row->service_number, 'name' => $row->service_name],
            'order' => ['number' => $row->order_number, 'customer' => ['code' => $row->customer_code, 'name' => $row->customer_name]],
            'package' => [
                'id' => $row->package_id, 'barcode' => $row->barcode, 'reference' => $row->reference, 'weight' => self::number($row->weight),
                'length' => self::number($row->length), 'width' => self::number($row->width), 'height' => self::number($row->height),
            ],
            'locationId' => $row->location_id, 'locationCode' => $locationCode,
            'preparation' => $row->line_status, 'alsoOn' => $alsoOn, 'updatedAt' => self::iso($row->line_updated_at),
            'replanned' => $replanned, 'unloadCondition' => null, 'unloadReason' => null,
        ];
    }

    /** Lue telle que la base la rend, sur le fuseau de l'application : comme un attribut daté de modèle, sans Carbon par ligne. */
    private static function iso(?string $at): ?string
    {
        return $at === null ? null : DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $at)->format(DATE_ATOM);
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
