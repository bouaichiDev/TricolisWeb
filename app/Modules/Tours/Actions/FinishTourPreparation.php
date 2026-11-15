<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Agencies\Models\DepotDock;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourPreparation;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Termine la préparation d'une tournée, au quai choisi (écart 9, AppIndoor « Fin de préparation »
 * puis choix du quai). **Ne change pas le statut de la tournée** : l'état vit dans
 * `tour_preparations`. Comme AppIndoor, la fin est permise avec un reste à préparer : il est
 * enregistré et affiché, jamais caché. Rejouée à l'identique (même quai), elle n'écrit rien ;
 * un autre quai met la ligne à jour, audité.
 */
final readonly class FinishTourPreparation
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Tour $tour, ?string $dockId, AuditContext $context): TourPreparation
    {
        return DB::transaction(function () use ($tour, $dockId, $context): TourPreparation {
            $dock = $dockId === null ? null : $this->dock($tour, $dockId);
            $current = TourPreparation::where('tour_id', $tour->id)->lockForUpdate()->first();

            if ($current !== null && $current->depot_dock_id === $dock?->id) {
                return $current;
            }

            $remaining = $this->remaining($tour);
            $before = $current?->only(['depot_dock_id', 'remaining_count']);
            $preparation = $current ?? new TourPreparation(['organization_id' => $tour->organization_id, 'tour_id' => $tour->id, 'version' => 0]);
            $preparation->forceFill([
                'depot_dock_id' => $dock?->id, 'remaining_count' => $remaining, 'finished_by' => $context->user?->id,
                'finished_at' => now(), 'version' => $preparation->version + 1,
            ])->save();

            $this->audit->execute($context->organizationId, $context->user, 'tour.preparation_finished', $tour, $before,
                ['dockId' => $dock?->id, 'dockCode' => $dock?->code, 'remaining' => $remaining], null, $context->ipAddress);

            return $preparation->load('dock');
        });
    }

    /** Un quai actif du dépôt de la tournée. */
    private function dock(Tour $tour, string $dockId): DepotDock
    {
        return DepotDock::active()->where('depot_id', $tour->depot_id)->whereKey($dockId)->first()
            ?? throw ValidationException::withMessages(['dockId' => ['Ce quai n’est pas un quai actif du dépôt de la tournée.']]);
    }

    /** Les colis des services actifs de la tournée encore « à préparer ». */
    private function remaining(Tour $tour): int
    {
        return DB::table('tour_stop_services as planned')
            ->join('tour_stops as stop', 'stop.id', '=', 'planned.tour_stop_id')
            ->join('order_service_packages as line', 'line.order_service_id', '=', 'planned.order_service_id')
            ->where('stop.tour_id', $tour->id)->where('planned.is_active_assignment', true)
            ->where('line.status', (string) config('mobile.depot.preparation.pending', 'pending'))
            ->count();
    }
}
