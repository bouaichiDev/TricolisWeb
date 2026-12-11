<?php

declare(strict_types=1);

namespace App\Modules\Planning\Estimates;

use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Planning\Jobs\RecomputeRouteEstimateJob;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;

/**
 * Marque périmés les estimés touchés par une modification, et met un recalcul en file.
 *
 * Seules les tournées **qui ont un estimé à jour** sont concernées : sans estimé,
 * rien à invalider et rien à payer. Une requête de lecture par modification
 * pertinente ; l'écriture et le Job seulement si un estimé bascule.
 * La lecture ({@see RouteEstimates::current()}) recompare de toute façon l'empreinte :
 * ces déclencheurs servent à recalculer tôt, pas à garantir la justesse.
 */
final class RouteEstimateInvalidator
{
    /** @param  list<string>  $tourIds */
    public static function tours(array $tourIds): void
    {
        self::mark(TourRouteEstimate::whereIn('tour_id', $tourIds));
    }

    /** Adresse d'un arrêt, ou du dépôt d'une tournée. */
    public static function address(string $addressId): void
    {
        self::mark(TourRouteEstimate::where(static fn (Builder $query) => $query
            ->whereIn('tour_id', TourStop::select('tour_id')->where('address_id', $addressId))
            ->orWhereIn('tour_id', Tour::select('id')->whereIn(
                'depot_id',
                EntityAddress::select('entity_id')->where('entity_type', MorphMap::DEPOT)->where('address_id', $addressId),
            ))));
    }

    /** Service commandé planifié (créneau, durée, charge). */
    public static function orderService(string $orderServiceId): void
    {
        self::mark(TourRouteEstimate::whereIn('tour_id', TourStop::select('tour_id')->whereIn(
            'id',
            TourStopService::select('tour_stop_id')->where('order_service_id', $orderServiceId)->where('is_active_assignment', true),
        )));
    }

    /** Service ajouté, retiré ou désactivé sur un arrêt. */
    public static function orderServiceOnStop(string $tourStopId): void
    {
        self::mark(TourRouteEstimate::whereIn('tour_id', TourStop::select('tour_id')->whereKey($tourStopId)));
    }

    public static function vehicle(string $vehicleId): void
    {
        self::mark(TourRouteEstimate::whereIn('tour_id', Tour::select('id')->where('vehicle_id', $vehicleId)));
    }

    /** @param  Builder<TourRouteEstimate>  $estimates */
    private static function mark(Builder $estimates): void
    {
        $tourIds = $estimates->whereNull('stale_at')->pluck('tour_id')->all();

        if ($tourIds === []) {
            return;
        }

        TourRouteEstimate::whereIn('tour_id', $tourIds)->whereNull('stale_at')->update(['stale_at' => now()]);

        foreach ($tourIds as $tourId) {
            RecomputeRouteEstimateJob::debounced($tourId);
        }
    }
}
