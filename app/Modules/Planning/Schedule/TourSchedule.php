<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

use App\Modules\Planning\DTOs\RouteLeg;
use App\Modules\Planning\Services\RouteGeometryService;
use App\Modules\Planning\Services\RoutingService;
use App\Modules\Planning\TomTom\TomTomAccounts;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Planning\TomTom\TomTomRouting;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\TourLoad;

/**
 * Calcule l'horaire (ETA) d'une tournée : dépôt → arrêts → dépôt.
 *
 * TomTom : **un** Calculate Route pour tous les points connus (segments, tracé,
 * départ prévu, trafic, véhicule). Autre fournisseur : `RoutingService` et
 * `RouteGeometryService`, inchangés. Un point sans coordonnées n'est pas envoyé :
 * les segments qui l'enjambent sont écartés, jamais réutilisés.
 *
 * Lève {@see TomTomFailure} (indisponible, quota, clé) : l'appelant décide. Seul
 * « aucune route » devient une alerte, avec des segments inconnus.
 */
final readonly class TourSchedule
{
    public function __construct(
        private TourScheduleInputs $inputs,
        private TourScheduleCalculator $calculator,
        private TomTomAccounts $accounts,
        private TomTomRouting $tomtom,
        private RoutingService $routing,
        private RouteGeometryService $geometry,
    ) {}

    public function compute(Tour $tour): ComputedSchedule
    {
        $input = $this->inputs->for($tour, resolve: true);
        $hash = $input->hash();
        $nodes = $input->nodes();
        $known = array_keys(array_filter($nodes, static fn (SchedulePoint $point): bool => $point->known()));
        $points = array_map(static fn (int $index): array => $nodes[$index]->pair(), $known);
        $alerts = [];
        $account = $this->accounts->for($tour->organization_id, RoutingService::CONFIGURATION_CODE);

        if ($account !== null) {
            try {
                // L'estimé a déjà son propre cache borné. Relire un résultat
                // intermédiaire prolongerait son TTL et le trafic serait ancien.
                $route = $this->tomtom->route($account, $points, $input->departure, $input->vehicleParameters, cache: false);
                [$legs, $geometry, $ttl] = [$route->legs, $route->geometry, $route->ttlSeconds];
            } catch (TomTomFailure $failure) {
                if ($failure->reason !== TomTomFailure::NO_ROUTE) {
                    throw $failure;
                }

                [$legs, $geometry, $ttl] = [[], [], self::defaultTtl()];
                $alerts[] = ['code' => 'no_route', 'stopId' => null];
            }
        } else {
            $legs = count($points) < 2 ? [] : $this->routing->legs($points, $tour->organization_id);
            $geometry = $legs === [] ? [] : $this->geometry->trace($points, $tour->organization_id);
            $ttl = self::defaultTtl();
        }

        $schedule = $this->calculator->calculate($this->withLoad($input, $tour), $this->byNode($nodes, $known, $legs), $alerts);

        // Un tracé entre points connus ne doit pas donner l'impression
        // qu'il dessert également un arrêt non situé.
        if (in_array('missing_coordinates', array_column($schedule['alerts'], 'code'), true)) {
            $geometry = [];
        }

        return new ComputedSchedule($hash, $account !== null ? TomTomAccounts::PROVIDER : 'configured', $ttl, $schedule, $geometry);
    }

    public static function defaultTtl(): int
    {
        return max(0, (int) config('services.tomtom.result_ttl_hours', 24)) * 3600;
    }

    /**
     * Un segment par paire de nœuds consécutifs : connu seulement si les deux nœuds le sont.
     *
     * @param  list<SchedulePoint>  $nodes
     * @param  list<int>  $known  indices des nœuds connus
     * @param  list<RouteLeg|null>  $legs  segments entre nœuds connus consécutifs
     * @return list<RouteLeg|null>
     */
    private function byNode(array $nodes, array $known, array $legs): array
    {
        $position = array_flip($known);
        $byNode = [];

        for ($index = 0; $index < count($nodes) - 1; $index++) {
            $byNode[] = isset($position[$index], $position[$index + 1])
                ? ($legs[$position[$index]] ?? null)
                : null;
        }

        return $byNode;
    }

    /**
     * Charge pour l’alerte de capacité : le service de charge (`TourLoad`) ; un total nul retombe sur les colonnes.
     * L'empreinte, elle, reste calculée sur les colonnes.
     */
    private function withLoad(ScheduleInput $input, Tour $tour): ScheduleInput
    {
        $figures = app(TourLoad::class)->of($tour);
        // Un total nul est inconnu : on garde alors les colonnes de la tournée.
        $load = [
            'weightKg' => $figures->weight > 0 ? $figures->weight : $input->load['weightKg'],
            'volumeM3' => $figures->volume > 0 ? $figures->volume : $input->load['volumeM3'],
        ];

        return new ScheduleInput(
            $input->tourId, $input->organizationId, $input->timezone, $input->departure, $input->plannedEnd,
            $input->start, $input->end, $input->stops, $input->vehicleId, $input->capacity, $load,
            $input->breakAfterSeconds, $input->breakSeconds, $input->vehicleParameters,
        );
    }
}
