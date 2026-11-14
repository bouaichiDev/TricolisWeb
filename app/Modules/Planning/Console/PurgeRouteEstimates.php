<?php

declare(strict_types=1);

namespace App\Modules\Planning\Console;

use App\Modules\Planning\Models\TourOptimizationProposal;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Planning\TomTom\TomTomAccounts;
use App\Modules\Planning\TomTom\TomTomStorageRights;
use Illuminate\Console\Command;

/**
 * Efface les estimés d'horaire et les propositions d'optimisation expirés.
 *
 * Ils portent des Résultats TomTom (distances, durées, tracés) : les CGU n'en
 * permettent la conservation que le temps du cache (TTL borné par max-age).
 *
 * Sans droit `proposal_metrics`, les chiffres TomTom des propositions encore gardées
 * (rangés avant ce réglage) sont effacés : l'ordre des arrêts, donnée Tricolis, reste.
 */
class PurgeRouteEstimates extends Command
{
    protected $signature = 'tricolis:purge-route-estimates';

    protected $description = 'Supprime les estimés d’horaire et propositions d’optimisation expirés.';

    public function handle(): int
    {
        $estimates = TourRouteEstimate::where('expires_at', '<=', now())->delete();
        $proposals = TourOptimizationProposal::where('expires_at', '<=', now())->delete();
        $blanked = TomTomStorageRights::allows(TomTomStorageRights::PROPOSAL_METRICS) ? 0 : $this->blankMetrics();

        $this->info(sprintf('%d estimé(s) et %d proposition(s) expirés supprimés, %d proposition(s) sans chiffres TomTom.', $estimates, $proposals, $blanked));

        return self::SUCCESS;
    }

    private function blankMetrics(): int
    {
        $count = 0;
        TourOptimizationProposal::where('provider', TomTomAccounts::PROVIDER)->each(function (TourOptimizationProposal $proposal) use (&$count): void {
            if ($proposal->current_metrics === [] && $proposal->proposed_metrics === [] && array_diff(array_keys((array) $proposal->gains), ['improved', 'blocking']) === []) {
                return;
            }

            $proposal->forceFill([
                'current_metrics' => [],
                'proposed_metrics' => [],
                'gains' => ['improved' => (bool) ($proposal->gains['improved'] ?? false), 'blocking' => array_sum($proposal->proposed_metrics['violations'] ?? []) > 0],
            ])->save();
            $count++;
        });

        return $count;
    }
}
