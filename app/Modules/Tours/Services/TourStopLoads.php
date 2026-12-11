<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Charge prévisionnelle arrêt par arrêt ({@see TourLoad::byStop()}), calculée uniquement sur les affectations visibles.
 * Une première livraison sans chargement dans la tournée suppose un départ avec les colis à bord.
 * Les prestations sans mouvement ne les déplacent pas. Mêmes règles de somme que la tournée : {@see TourLoadSum}.
 */
final readonly class TourStopLoads
{
    public function __construct(private TourLoadRows $rows) {}

    /**
     * @param  Collection<int, Tour>  $tours
     * @param  array<string, list<array<string, mixed>>>  $stopsByTour
     * @return array<string, array<string, array<string, mixed>>> tournée => arrêt => charge manipulée et à bord
     */
    public function forTours(Collection $tours, array $stopsByTour): array
    {
        $serviceIds = static fn (array $stops): array => collect($stops)
            ->flatMap(fn (array $stop) => $stop['orderServiceIds'])->unique()->values()->all();
        $ids = $serviceIds(array_merge(...array_values($stopsByTour)));
        $services = DB::table('order_services')->leftJoin('services', 'services.id', '=', 'order_services.service_id')
            ->whereIn('order_services.id', $ids)
            ->get(['order_services.id', 'order_services.order_id', 'order_services.service_id',
                'order_services.weight', 'order_services.volume', 'order_services.package_count', 'order_services.status', 'services.code'])
            ->keyBy('id');
        $lines = $this->rows->lines($ids);
        $packages = $this->rows->packagesWithAncestors(collect($lines)->flatten(1)->pluck('package_id')->unique()->values()->all());
        $loadingIdsByOrganization = [];
        $result = [];
        foreach ($tours as $tour) {
            $stops = $stopsByTour[$tour->id] ?? [];
            if ($stops === []) {
                continue;
            }
            $loadingIds = $loadingIdsByOrganization[$tour->organization_id] ??= $this->rows->loadingServiceIds($tour->organization_id);
            $ownIds = $serviceIds($stops);
            $result[$tour->id] = $this->calculate(
                $tour, $stops, $services->only($ownIds), array_intersect_key($lines, array_flip($ownIds)), $packages, $loadingIds,
            );
        }

        return $result;
    }

    private function calculate(Tour $tour, array $stops, Collection $services, array $lines, array $packages, array $loadingIds): array
    {
        $isLoading = static fn (object $service): bool => in_array($service->service_id, $loadingIds, true);
        $isDelivery = static fn (object $service): bool => strtoupper((string) $service->code) === 'DELIVERY';
        $lines = $this->shareLines($services, $lines, $isLoading, $isDelivery);
        $sum = new TourLoadSum($loadingIds, [], []);
        $measure = static function (array $rows, array $links) use ($sum, $packages): array {
            $load = $sum->of($rows, $links, $packages);

            return [...$load->toArray(), 'weightKg' => $load->weight, 'volumeM3' => $load->volume];
        };
        $moves = [];
        $first = [];
        $cargo = [];
        $uncertain = false;
        foreach ($stops as $stop) {
            if (in_array($stop['status'], ['skipped', 'cancelled'], true)) {
                continue;
            }
            foreach ($stop['orderServiceIds'] as $id) {
                $service = $services->get($id);
                if ($service === null) {
                    continue;
                }
                $loading = $isLoading($service);
                if (! $loading && ! $isDelivery($service)) {
                    continue;
                }
                $keys = [];
                foreach ($lines[$id] ?? [] as $line) {
                    $key = 'package:'.$line->package_id;
                    $keys[] = $key;
                    $cargo[$key] = [(object) ['id' => $key, 'order_id' => $service->order_id, 'service_id' => null], [$line]];
                }
                // Les quantités déclarées sans identifiant restent utiles pour
                // les totaux de l'arrêt, mais leur mouvement ne peut être suivi.
                $uncertain = $uncertain || ($keys === [] && ($service->package_count > 0 || $service->weight > 0 || $service->volume > 0));
                foreach ($keys as $key) {
                    $first[$key] ??= $loading;
                }
                if ($keys !== []) {
                    $moves[$stop['id']][] = [$loading, $keys];
                }
            }
        }

        $aboard = array_filter($first, static fn (bool $loading): bool => ! $loading);
        $truckLoad = static function () use (&$aboard, $cargo, $measure, $uncertain): array {
            $rows = [];
            $links = [];
            foreach ($aboard as $key => $_) {
                [$rows[], $links[$key]] = $cargo[$key];
            }
            $load = $measure($rows, $links);
            $load['weightComplete'] = $load['weightComplete'] && ! $uncertain;
            $load['volumeComplete'] = $load['volumeComplete'] && ! $uncertain;

            return $load;
        };
        $capacityWeight = (float) ($tour->vehicle?->payload_capacity ?? 0);
        $capacityVolume = (float) ($tour->vehicle?->volume_capacity ?? 0);
        $result = [];
        foreach ($stops as $stop) {
            $rows = $services->only(collect($stop['orderServiceIds'])->all())->values()->all();
            $after = $truckLoad();
            $peakWeight = $after['weightKg'];
            $peakVolume = $after['volumeM3'];
            foreach ($moves[$stop['id']] ?? [] as [$loading, $keys]) {
                foreach ($keys as $key) {
                    if ($loading) {
                        $aboard[$key] = true;
                    } else {
                        unset($aboard[$key]);
                    }
                }
                $after = $truckLoad();
                $peakWeight = max($peakWeight, $after['weightKg']);
                $peakVolume = max($peakVolume, $after['volumeM3']);
            }
            $result[$stop['id']] = [
                'handledLoad' => $measure($rows, $lines),
                'truckLoad' => [
                    ...$after,
                    'peakWeightKg' => $peakWeight,
                    'peakVolumeM3' => $peakVolume,
                    'weightExceeded' => $capacityWeight > 0 && $peakWeight > $capacityWeight,
                    'volumeExceeded' => $capacityVolume > 0 && $peakVolume > $capacityVolume,
                ],
            ];
        }

        return $result;
    }

    /**
     * Un chargement et une livraison uniques d'une commande peuvent partager les mêmes colis
     * lorsqu'une seule des deux lignes les référence.
     */
    private function shareLines(Collection $services, array $lines, callable $isLoading, callable $isDelivery): array
    {
        foreach ($services->groupBy('order_id') as $orderServices) {
            $loads = $orderServices->filter($isLoading)->values();
            $deliveries = $orderServices->filter($isDelivery)->values();
            if ($loads->count() !== 1 || $deliveries->count() !== 1) {
                continue;
            }
            foreach ([[$loads->first(), $deliveries->first()], [$deliveries->first(), $loads->first()]] as [$target, $source]) {
                $sourceLines = $lines[$source->id] ?? [];
                if (! isset($lines[$target->id]) && $sourceLines !== []
                    && (int) $target->package_count === count(array_unique(array_column($sourceLines, 'package_id')))) {
                    $lines[$target->id] = $sourceLines;
                }
            }
        }

        return $lines;
    }
}
