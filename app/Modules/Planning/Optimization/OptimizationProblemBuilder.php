<?php

declare(strict_types=1);

namespace App\Modules\Planning\Optimization;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Planning\DTOs\DistanceMatrix;
use App\Modules\Planning\Schedule\ScheduleInput;
use App\Modules\Planning\Schedule\ScheduleStop;
use App\Modules\Planning\Services\LoadingServices;
use App\Modules\Tours\Models\TourStopService;
use Carbon\CarbonImmutable;

/**
 * Traduit une tournée en {@see OptimizationProblem}.
 *
 * - **précédence** : un arrêt qui porte le chargement d'une commande (service dont
 *   le code est un chargement, {@see LoadingServices}) précède ses livraisons ;
 * - **capacité** : `order_services.weight/volume`. Une commande chargée en route
 *   est prise à son chargement (somme de ses livraisons) ; sinon elle part du dépôt ;
 * - **verrous** : arrêts demandés, et arrêts déjà arrivés, en cours ou faits ;
 * - **fenêtres** : en secondes depuis le départ, seulement si le départ est connu.
 * Aucune priorité : ni les commandes, ni les services, ni les clients n'en portent.
 */
final readonly class OptimizationProblemBuilder
{
    public function __construct(private LoadingServices $loading) {}

    /** @param  list<string>  $lockedStopIds */
    public function build(ScheduleInput $input, DistanceMatrix $matrix, array $lockedStopIds): OptimizationProblem
    {
        $organization = Organization::find($input->organizationId);
        $loadingIds = $organization === null ? [] : $this->loading->serviceIds($organization);
        $lines = TourStopService::with('orderService:id,order_id,service_id,weight,volume')
            ->whereIn('tour_stop_id', array_map(static fn (ScheduleStop $stop): string => $stop->stopId, $input->stops))
            ->where('is_active_assignment', true)->get()->groupBy('tour_stop_id');

        $service = $windows = $locked = $loadsAt = $deliveries = [];

        foreach ($input->stops as $position => $stop) {
            $index = $position + 1;
            $service[$index] = $stop->serviceSeconds;
            $windows[$index] = $this->window($input, $stop);

            if ($stop->started() || in_array($stop->stopId, $lockedStopIds, true)) {
                $locked[$position] = $index;
            }

            foreach ($lines->get($stop->stopId, collect()) as $line) {
                $orderService = $line->orderService;

                if ($orderService === null) {
                    continue;
                }

                if (in_array($orderService->service_id, $loadingIds, true)) {
                    $loadsAt[$orderService->order_id][$index] = true;
                } else {
                    $deliveries[$orderService->order_id][] = [$index, (float) $orderService->weight, (float) $orderService->volume];
                }
            }
        }

        $deltas = array_fill_keys(array_keys($service), [0.0, 0.0]);
        $initial = [0.0, 0.0];
        $precedence = [];

        foreach ($deliveries as $orderId => $drops) {
            $pickups = array_keys($loadsAt[$orderId] ?? []);

            foreach ($drops as [$index, $weight, $volume]) {
                $deltas[$index] = [$deltas[$index][0] - $weight, $deltas[$index][1] - $volume];

                if ($pickups === []) {
                    $initial = [$initial[0] + $weight, $initial[1] + $volume];

                    continue;
                }

                // Pris au premier chargement de la commande ; chaque chargement précède la livraison.
                $deltas[$pickups[0]] = [$deltas[$pickups[0]][0] + $weight, $deltas[$pickups[0]][1] + $volume];

                foreach ($pickups as $pickup) {
                    if ($pickup !== $index) {
                        $precedence[] = [$pickup, $index];
                    }
                }
            }
        }

        return new OptimizationProblem(
            stopIds: array_map(static fn (ScheduleStop $stop): string => $stop->stopId, $input->stops),
            matrix: $matrix,
            service: $service,
            windows: $windows,
            deltas: $deltas,
            initialLoad: $initial,
            // L'optimiseur compte en nombres : la capacité réelle n'y sert qu'à pénaliser une surcharge.
            capacity: array_map(static fn (?string $value): ?float => $value === null ? null : (float) $value,
                [$input->capacity['weightKg'] ?? null, $input->capacity['volumeM3'] ?? null]),
            precedence: array_values(array_unique($precedence, SORT_REGULAR)),
            locked: $locked,
            breakAfterSeconds: $input->breakAfterSeconds,
            breakSeconds: $input->breakSeconds,
        );
    }

    /** @return array{0: ?int, 1: ?int} */
    private function window(ScheduleInput $input, ScheduleStop $stop): array
    {
        if ($input->departure === null || ! $stop->hasWindow()) {
            return [null, null];
        }

        // Fenêtre d'adresse : le jour du créneau demandé, sinon celui du départ.
        $day = ($stop->windowFrom ?? $stop->windowTo ?? $input->departure)->startOfDay();
        [$from, $to] = $stop->windowOn(CarbonImmutable::parse($day->toDateString(), $input->timezone));
        $offset = static fn (?CarbonImmutable $at): ?int => $at === null ? null : (int) $input->departure->diffInSeconds($at, false);

        return [$offset($from), $offset($to)];
    }
}
