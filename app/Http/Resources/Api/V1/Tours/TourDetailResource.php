<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Tours;

use App\Http\Resources\Api\V1\Drivers\DriverCompactResource;
use App\Http\Resources\Api\V1\Fleet\VehicleCompactResource;
use App\Http\Resources\Api\V1\Providers\ProviderCompactResource;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\DepartedResources;
use App\Modules\Tours\Services\TourCapacity;
use App\Modules\Tours\Services\TourLoad;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Détail d'une tournée.
 *
 * Les relations ne sont restituées que si le contrôleur les a explicitement
 * chargées : le §26 interdit de tirer tout l'agrégat sur une lecture.
 *
 * Tournée partie : ensemble roulant, capacités et engins se lisent sur
 * l'instantané du départ ({@see DepartedResources}), jamais ses coûts.
 *
 * @mixin Tour
 */
class TourDetailResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'organizationId' => $this->organization_id,
            'tourNumber' => $this->tour_number,
            'tourDate' => $this->tour_date?->toDateString(),
            'agencyId' => $this->agency_id,
            'depotId' => $this->depot_id,
            'providerId' => $this->provider_id,
            'vehicleId' => $this->vehicle_id,
            'driverId' => $this->driver_id,
            'tourType' => $this->tour_type,
            'instructions' => $this->instructions,
            'plannedStartAt' => $this->planned_start_at?->toIso8601String(),
            'plannedEndAt' => $this->planned_end_at?->toIso8601String(),
            'actualStartAt' => $this->actual_start_at?->toIso8601String(),
            'actualEndAt' => $this->actual_end_at?->toIso8601String(),
            'totalWeight' => $this->total_weight,
            'totalVolume' => $this->total_volume,
            'totalPackages' => $this->total_packages,
            'totalCustomers' => $this->total_customers,
            // Même calcul que `total*` ({@see TourLoad}), avec la complétude et la charge restante.
            'load' => app(TourLoad::class)->shown($this->resource),
            'drivingTimeMinutes' => $this->driving_time_minutes,
            'workingTimeMinutes' => $this->working_time_minutes,
            'distanceMeters' => $this->distance_meters,
            'status' => $this->status->value,
            'provider' => new ProviderCompactResource($this->whenLoaded('provider')),
            'driver' => new DriverCompactResource($this->whenLoaded('driver')),
            'vehicle' => new VehicleCompactResource($this->whenLoaded('vehicle')),
            'combination' => $this->whenLoaded('trailers', fn (): ?array => CombinationPayload::detail($this->resource)),
            // Capacité réelle : véhicule et remorques, moins la place des engins embarqués.
            'capacities' => $this->whenLoaded('handlingEquipment', fn (): object => (object) app(TourCapacity::class)->of($this->resource)),
            'handlingEquipment' => $this->whenLoaded('handlingEquipment', function (): array {
                $snapshots = DepartedResources::of($this->resource);

                return $this->handlingEquipment->map(fn ($e) => DepartedResources::overlay($e, $snapshots))->map(fn ($e): array => [
                    'id' => $e->id, 'code' => $e->code, 'name' => $e->name, 'weightKg' => $e->weight_kg,
                    'occupiedVolumeM3' => $e->occupied_volume_m3, 'occupiedFloorM' => $e->occupied_floor_m,
                ])->all();
            }),
            'crew' => TourCrewMemberResource::collection($this->whenLoaded('crewMembers')),
            'stops' => TourStopResource::collection($this->whenLoaded('stops')),
            'periods' => TourPeriodResource::collection($this->whenLoaded('periods')),
            // Fin de préparation au dépôt et quai (écart 9) : `null` tant qu'elle n'est pas faite.
            'preparation' => $this->whenLoaded('preparation', fn (): ?array => $this->preparation === null ? null : [
                'finishedAt' => $this->preparation->finished_at?->toIso8601String(), 'remaining' => $this->preparation->remaining_count,
                'dock' => $this->preparation->dock === null ? null : ['code' => $this->preparation->dock->code, 'name' => $this->preparation->dock->name],
            ]),
            // Premier départ : seulement sur la fiche (`loadMin`), jamais sur une liste.
            'resourcesCapturedAt' => $this->when(
                array_key_exists('resource_snapshots_min_captured_at', $this->getAttributes()),
                fn (): ?string => $this->resource_snapshots_min_captured_at === null ? null
                    : CarbonImmutable::parse($this->resource_snapshots_min_captured_at, 'UTC')
                        ->setTimezone(OrganizationClock::timezone($this->organization_id))->toIso8601String(),
            ),
            'stopCount' => $this->whenCounted('stops'),
            'periodCount' => $this->whenCounted('periods'),
        ];
    }
}
