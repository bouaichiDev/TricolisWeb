<?php

declare(strict_types=1);

namespace App\Modules\Planning\Jobs;

use App\Modules\Planning\Estimates\RouteEstimates;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Tours\Models\Tour;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

/**
 * Recalcule l'estimé d'horaire d'une tournée, **en file et différé**.
 *
 * Unique par tournée : les modifications rapprochées (réordonner touche chaque
 * arrêt deux fois) ne lancent qu'un calcul, qui lit l'état final à l'exécution.
 * Un estimé déjà à jour n'est pas recalculé : rien n'est payé deux fois.
 * Un échec TomTom est journalisé (sans clé) ; l'estimé reste périmé.
 */
class RecomputeRouteEstimateJob implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public function __construct(public readonly string $tourId) {}

    public static function debounced(string $tourId): void
    {
        self::dispatch($tourId)
            ->delay(now()->addSeconds(max(0, (int) config('services.tomtom.recompute_debounce_seconds', 30))))
            ->afterCommit();
    }

    public function uniqueId(): string
    {
        return $this->tourId;
    }

    /** Le verrou tombe à la fin du Job ; ce plafond ne sert qu'après un plantage. */
    public function uniqueFor(): int
    {
        return max(0, (int) config('services.tomtom.recompute_debounce_seconds', 30)) + 300;
    }

    public function handle(RouteEstimates $estimates): void
    {
        $tour = Tour::find($this->tourId);

        if ($tour === null || in_array($tour->status->value, ['completed', 'cancelled'], true) || $estimates->upToDate($tour)) {
            return;
        }

        try {
            $estimates->recompute($tour);
        } catch (TomTomFailure $failure) {
            Log::warning('Estimé d’horaire non recalculé', ['tour' => $this->tourId, 'reason' => $failure->reason]);
        }
    }
}
