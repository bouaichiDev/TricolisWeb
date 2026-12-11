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
use Illuminate\Support\Facades\Log;

/**
 * Fige les ressources d’une tournée à son premier départ : une ligne par
 * ressource (`TourResourceRoles`), la ressource lue à l’instant du départ
 * (`actual_start_at`), coûts toujours compris quel que soit l’auteur du départ.
 *
 * Appelée dans la transaction de `DepartTour`, tournée déjà verrouillée. Aucun
 * verrou de ressource ici, lectures simples : l’ordre ressource → tournée tient.
 * Idempotente : si la tournée a déjà un instantané, rien n’est réécrit (la clé
 * unique tour × ressource reste le filet).
 *
 * Le camion est parti : une ressource introuvable (supprimée, autre
 * organisation) est sautée et journalisée, jamais une raison de refuser le départ.
 */
final readonly class CaptureTourResources
{
    public function __construct(private ResourceHistory $history) {}

    public function execute(Tour $tour): void
    {
        if (TourResourceSnapshot::where('tour_id', $tour->id)->exists()) {
            return;
        }

        $at = CarbonImmutable::instance($tour->actual_start_at ?? now());

        foreach (TourResourceRoles::of($tour) as $resource) {
            try {
                $snapshot = $this->history->at(ResourceType::from($resource['type']), $resource['id'], $tour->organization_id, $at, withCosts: true);
            } catch (ModelNotFoundException) {
                Log::warning('Instantané de départ : ressource introuvable, ignorée.', ['tourId' => $tour->id, ...$resource]);

                continue;
            }

            TourResourceSnapshot::create([
                'organization_id' => $tour->organization_id,
                'tour_id' => $tour->id,
                'resource_type' => $resource['type'],
                'resource_id' => $resource['id'],
                'role' => $resource['role'],
                'snapshot' => $snapshot->toArray(),
                'captured_at' => $at->utc(),
            ]);
        }
    }
}
