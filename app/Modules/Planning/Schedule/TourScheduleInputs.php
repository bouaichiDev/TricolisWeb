<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

use App\Modules\Addresses\Models\Address;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Fleet\Services\RollingCombination;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Planning\Services\DepotLocation;
use App\Modules\Planning\Services\GeocodingService;
use App\Modules\Planning\TomTom\VehicleParameters;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\TourCapacity;
use Carbon\CarbonImmutable;
use DateTimeInterface;

/**
 * Lit en base les entrées de l'horaire d'une tournée.
 *
 * - départ et arrivée : l'adresse du dépôt ({@see DepotLocation}) ; l'arrivée est le dépôt de
 *   retour du véhicule s'il en a un autre et qu'on sait le situer, sinon le dépôt de la tournée ;
 * - heure de départ : `planned_start_at`, **heure murale** de l'organisation
 *   (saisie comme une heure du lieu, rendue avec `+00:00`) : on relit ses chiffres
 *   dans le fuseau de l'organisation. Même règle pour `requested_from/to` ;
 * - arrêts passés (`skipped`) ou annulés : hors trajet ;
 * - capacité (alerte de surcharge, optimiseur) : la capacité réelle {@see TourCapacity}, engins retranchés,
 *   en chaînes bcmath ; les paramètres physiques du calcul d'itinéraire restent ceux, bruts, de l'ensemble roulant.
 *
 * `$resolve` géocode au passage ce qui manque (calcul) ; sans lui, rien d'externe
 * n'est appelé (comparaison d'empreinte à la lecture).
 */
final readonly class TourScheduleInputs
{
    public const array EXCLUDED_STATUSES = ['skipped', 'cancelled'];

    public function __construct(private DepotLocation $depots, private GeocodingService $geocoding, private TourCapacity $capacity) {}

    public function for(Tour $tour, bool $resolve = false): ScheduleInput
    {
        $timezone = OrganizationClock::timezone($tour->organization_id);
        $stops = $tour->stops()->with([
            'address',
            'services' => static fn ($services) => $services->where('is_active_assignment', true),
            'services.orderService.service:id,default_duration_minutes',
        ])->orderBy('sequence')->get()
            ->reject(static fn (TourStop $stop): bool => in_array($stop->status->value, self::EXCLUDED_STATUSES, true))
            ->values();

        $depot = $this->depotPoint($tour->depot_id === null ? null : $tour->depot, $tour->organization_id, $resolve);
        $vehicle = $tour->vehicle_id === null ? null : $tour->vehicle;
        $end = $this->endPoint($tour, $vehicle?->end_depot_id, $depot, $resolve);
        // Relue à chaque appel (une requête, jamais de chargement paresseux) : une
        // relation en mémoire périmerait l'empreinte après un attelage.
        $combination = $vehicle === null ? null : RollingCombination::of($vehicle, $tour->trailers()->get());

        return new ScheduleInput(
            tourId: $tour->id,
            organizationId: $tour->organization_id,
            timezone: $timezone,
            departure: self::wall($tour->planned_start_at, $timezone),
            plannedEnd: self::wall($tour->planned_end_at, $timezone),
            start: $depot,
            end: $end,
            stops: $stops->map(fn (TourStop $stop): ScheduleStop => $this->stop($stop, $tour, $timezone, $resolve))->all(),
            vehicleId: $vehicle?->id,
            capacity: $this->capacity($tour, $vehicle !== null),
            load: [
                'weightKg' => (float) $tour->total_weight > 0 ? (float) $tour->total_weight : null,
                'volumeM3' => (float) $tour->total_volume > 0 ? (float) $tour->total_volume : null,
            ],
            breakAfterSeconds: max(0, (int) config('mobile.breaks.after_minutes', 240)) * 60,
            breakSeconds: max(0, (int) config('mobile.breaks.duration_minutes', 45)) * 60,
            vehicleParameters: VehicleParameters::forCombination($combination),
        );
    }

    /**
     * Capacité réelle, sur une copie sans relation (relue, comme l'ensemble roulant) ; une valeur nulle ou absente
     * est inconnue, donc non contrôlée.
     *
     * @return array{weightKg: ?string, volumeM3: ?string}
     */
    private function capacity(Tour $tour, bool $hasVehicle): array
    {
        $capacities = $hasVehicle ? $this->capacity->of($tour->withoutRelations()) : [];
        $known = static fn (?string $value): ?string => $value !== null && bccomp($value, '0', 4) > 0 ? $value : null;

        return ['weightKg' => $known($capacities['kg'] ?? null), 'volumeM3' => $known($capacities['m3'] ?? null)];
    }

    /** Heure murale relue dans le fuseau de l'organisation. */
    public static function wall(?DateTimeInterface $value, string $timezone): ?CarbonImmutable
    {
        return $value === null ? null : CarbonImmutable::parse($value->format('Y-m-d H:i:s'), $timezone);
    }

    /**
     * Dépôt de retour du véhicule s'il diffère de celui de la tournée et qu'on sait le situer ;
     * sinon le point de départ (retour au dépôt de la tournée).
     */
    private function endPoint(Tour $tour, ?string $endDepotId, SchedulePoint $start, bool $resolve): SchedulePoint
    {
        if ($endDepotId === null || $endDepotId === $tour->depot_id) {
            return $start;
        }

        $point = $this->depotPoint(Depot::find($endDepotId), $tour->organization_id, $resolve);

        return $point->known() ? $point : $start;
    }

    private function depotPoint(?Depot $depot, string $organizationId, bool $resolve): SchedulePoint
    {
        $address = $depot === null ? null : $this->depots->addressOf($depot);

        if ($address !== null && $resolve) {
            $this->locate($address, $organizationId);
        }

        return new SchedulePoint($depot?->name, ...$this->coordinates($address));
    }

    private function stop(TourStop $stop, Tour $tour, string $timezone, bool $resolve): ScheduleStop
    {
        $address = $stop->address;

        if ($address !== null && $resolve) {
            $this->locate($address, $tour->organization_id);
        }

        $from = $to = null;
        $seconds = 0;
        $orderIds = [];

        foreach ($stop->services as $line) {
            $service = $line->orderService;

            if ($service === null) {
                continue;
            }

            $orderIds[] = (string) $service->order_id;
            $minutes = (int) $service->required_time_minutes > 0
                ? (int) $service->required_time_minutes
                : (int) ($service->service?->default_duration_minutes ?? 0);
            $seconds += $minutes * 60;
            $serviceFrom = self::wall($service->requested_from, $timezone);
            $serviceTo = self::wall($service->requested_to, $timezone);
            $from = $serviceFrom !== null && ($from === null || $serviceFrom->greaterThan($from)) ? $serviceFrom : $from;
            $to = $serviceTo !== null && ($to === null || $serviceTo->lessThan($to)) ? $serviceTo : $to;
        }

        return new ScheduleStop(
            stopId: $stop->id,
            sequence: $stop->sequence,
            status: $stop->status->value,
            point: new SchedulePoint($address?->name ?? $address?->city, ...$this->coordinates($address)),
            serviceSeconds: $seconds,
            windowFrom: $from,
            windowTo: $to,
            addressFrom: $address?->time_window_from ?: null,
            addressTo: $address?->time_window_to ?: null,
            orderIds: array_values(array_unique($orderIds)),
        );
    }

    private function locate(Address $address, string $organizationId): void
    {
        if ($address->latitude === null || $address->longitude === null) {
            $this->geocoding->locate($address, $organizationId);
            $address->refresh();
        }
    }

    /** @return array{0: ?float, 1: ?float} */
    private function coordinates(?Address $address): array
    {
        return $address?->latitude === null || $address->longitude === null
            ? [null, null]
            : [(float) $address->latitude, (float) $address->longitude];
    }
}
