<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Tours\DTOs\TourLoadFigures;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Source unique de la charge d'une tournée : poids, volume, colis, et ce qui reste à bord.
 *
 * Périmètre : les colis liés (`order_service_packages`) aux services affectés
 * activement (`is_active_assignment`) aux arrêts de la tournée. Règles : {@see TourLoadSum}.
 * `TourTotals` et `RecalculateTourTotals` en écrivent `tours.total_*` ; les
 * ressources et la carte mobile la servent ({@see self::shown()}). Arrêt par arrêt : {@see TourStopLoads}.
 *
 * Pour une liste, `forTours` : un nombre fixe de requêtes, quel que soit le nombre de tournées.
 */
final readonly class TourLoad
{
    public function __construct(private TourLoadRows $rows, private TourStopLoads $stops) {}

    public function of(Tour $tour): TourLoadFigures
    {
        return $this->forTours(collect([$tour]))[$tour->id];
    }

    /**
     * @param  list<array<string, mixed>>  $stops
     * @return array<string, array<string, mixed>>
     */
    public function byStop(Tour $tour, array $stops): array
    {
        return $this->stops->forTours(collect([$tour]), [$tour->id => $stops])[$tour->id] ?? [];
    }

    /**
     * @param  Collection<int, Tour>  $tours
     * @param  array<string, list<array<string, mixed>>>  $stopsByTour
     * @return array<string, array<string, array<string, mixed>>>
     */
    public function byStopsForTours(Collection $tours, array $stopsByTour): array
    {
        return $this->stops->forTours($tours, $stopsByTour);
    }

    /**
     * @param  Collection<int, Tour>  $tours
     * @param  array<string, list<string>>  $notInTruck  tournée => colis hors de ce camion (carte : restés chez le chauffeur précédent)
     * @return array<string, TourLoadFigures> tournée => sa charge
     */
    public function forTours(Collection $tours, array $notInTruck = []): array
    {
        if ($tours->isEmpty()) {
            return [];
        }
        $services = DB::table('tour_stop_services')
            ->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
            ->join('order_services', 'order_services.id', '=', 'tour_stop_services.order_service_id')
            ->whereIn('tour_stops.tour_id', $tours->pluck('id')->all())
            ->where('tour_stop_services.is_active_assignment', true)
            ->get(['tour_stops.tour_id', 'order_services.id', 'order_services.order_id', 'order_services.service_id',
                'order_services.weight', 'order_services.volume', 'order_services.package_count', 'order_services.status'])
            // Un service actif sur deux arrêts de la même tournée ne compte qu'une fois.
            ->unique(static fn (object $row): string => $row->tour_id.'|'.$row->id)
            ->groupBy('tour_id');
        $lines = $this->rows->lines($services->flatten(1)->pluck('id')->unique()->values()->all());
        $packages = $this->rows->packagesWithAncestors(collect($lines)->flatten(1)->pluck('package_id')->unique()->values()->all());
        $sums = [];

        return $tours->mapWithKeys(function (Tour $tour) use ($services, $lines, $packages, $notInTruck, &$sums): array {
            $sum = $sums[$tour->organization_id] ??= new TourLoadSum(
                $this->rows->loadingServiceIds($tour->organization_id),
                array_values(array_filter([...(array) config('mobile.depot.gone_statuses', []), config('mobile.returns.unloaded'), config('mobile.returns.returned')])),
                (array) config('mobile.driver.service_final', []),
            );
            $own = $services->get($tour->id, collect())->values()->all();

            return [$tour->id => $own === [] ? TourLoadFigures::empty() : $sum->of($own, $lines, $packages, $notInTruck[$tour->id] ?? [])];
        })->all();
    }

    /**
     * Ce qu'une ressource ou la carte affiche. Tournée réservée (composition en
     * cours) : les totaux figés en colonnes, complétude inconnue (`null`), sauf
     * pour celui qui la compose (`$reveal`).
     *
     * @return array<string, mixed>
     */
    public function shown(Tour $tour, ?TourLoadFigures $figures = null, bool $reveal = false): array
    {
        if ($tour->locked_by !== null && ! $reveal) {
            return [
                'weightKg' => (float) $tour->total_weight > 0 ? (float) $tour->total_weight : null, 'weightComplete' => null,
                'volumeM3' => (float) $tour->total_volume > 0 ? (float) $tour->total_volume : null, 'volumeComplete' => null,
                'packageCount' => (int) $tour->total_packages, 'remaining' => null, 'frozen' => true,
            ];
        }

        return [...($figures ?? $this->of($tour))->toArray(), 'frozen' => false];
    }
}
