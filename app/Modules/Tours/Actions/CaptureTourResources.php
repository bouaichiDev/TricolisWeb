<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\ResourceHistory;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourResourceSnapshot;
use App\Modules\Tours\Services\TourResourceRoles;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Log;

/**
 * Fige les ressources d’une tournée à son premier départ : une ligne par
 * ressource (`TourResourceRoles`), la ressource lue à l’instant du départ
 * (`actual_start_at`), coûts toujours compris quel que soit l’auteur du départ :
 * ceux du jour local du départ et ceux du jour de la tournée (fusionnés par
 * identifiant), pour qu’un départ la veille ou un statut posé plus tard ne
 * perde pas le taux du jour de la tournée.
 *
 * Prise quand la tournée entre dans un statut « parti » depuis un statut qui ne
 * l’est pas, quel que soit le chemin (`onStatusChange`, appelé par
 * `UpdateTourAction` — départ mobile, modification, portail fournisseur — et
 * par `ChangeTourStatus`). Statuts « partis » : `mobile.returns.departed_tour_statuses`.
 *
 * Appelée dans la transaction de l’appelant, tournée déjà verrouillée. Aucun
 * verrou de ressource ici, lectures simples : l’ordre ressource → tournée tient.
 * Idempotente : si la tournée a déjà un instantané, rien n’est réécrit ; un
 * doublon concurrent bute sur la clé unique tour × ressource et est ignoré.
 *
 * Le camion est parti : une ressource introuvable (supprimée, autre
 * organisation) est sautée et journalisée, jamais une raison de refuser le départ.
 */
final readonly class CaptureTourResources
{
    public function __construct(private ResourceHistory $history) {}

    /** @return list<string> statuts « partis » (configuration, référentiel `tour`) */
    public static function departedStatuses(): array
    {
        return array_values(array_map('strval', (array) config('mobile.returns.departed_tour_statuses')));
    }

    /** Fige les ressources si la tournée vient d’entrer dans un statut « parti » (`$from` : statut avant). */
    public function onStatusChange(?string $from, Tour $tour): void
    {
        $departed = self::departedStatuses();
        if (! in_array($from, $departed, true) && in_array($tour->status?->value, $departed, true)) {
            $this->execute($tour);
        }
    }

    public function execute(Tour $tour): void
    {
        if (TourResourceSnapshot::where('tour_id', $tour->id)->exists()) {
            return;
        }

        $at = CarbonImmutable::instance($tour->actual_start_at ?? now());
        $rows = [];
        foreach (TourResourceRoles::of($tour) as $resource) {
            try {
                $type = ResourceType::from($resource['type']);
                $snapshot = $this->history->at($type, $resource['id'], $tour->organization_id, $at, withCosts: true);
            } catch (ModelNotFoundException) {
                Log::warning('Instantané de départ : ressource introuvable, ignorée.', ['tourId' => $tour->id, ...$resource]);

                continue;
            }
            $rows[] = [
                'organization_id' => $tour->organization_id, 'tour_id' => $tour->id, 'resource_type' => $resource['type'],
                'resource_id' => $resource['id'], 'role' => $resource['role'], 'captured_at' => $at->utc(),
                'snapshot' => [...$snapshot->toArray(), 'costs' => $this->withTourDayCosts($snapshot->costs, $type, $resource['id'], $tour)],
            ];
        }

        try {
            foreach ($rows as $row) {
                TourResourceSnapshot::create($row);
            }
        } catch (UniqueConstraintViolationException) {
            // Un départ concurrent a figé la tournée le premier : son instantané fait foi.
        }
    }

    /**
     * Coûts du jour du départ ∪ coûts valides le jour de la tournée, par identifiant.
     *
     * @param  list<array<string, mixed>>  $costs
     * @return list<array<string, mixed>>
     */
    private function withTourDayCosts(array $costs, ResourceType $type, string $resourceId, Tour $tour): array
    {
        $byId = [];
        foreach ([...$costs, ...$this->history->costsOn($type, $resourceId, $tour->organization_id, $tour->tour_date->toDateString())] as $cost) {
            $byId[(string) $cost['id']] = $cost;
        }

        return array_values($byId);
    }
}
