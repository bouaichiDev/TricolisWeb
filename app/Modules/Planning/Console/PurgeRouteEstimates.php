<?php

declare(strict_types=1);

namespace App\Modules\Planning\Console;

use App\Modules\Planning\Models\TourOptimizationProposal;
use App\Modules\Planning\Models\TourRouteEstimate;
use Illuminate\Console\Command;

/**
 * Efface les estimés d'horaire et les propositions d'optimisation expirés.
 *
 * Ils portent des Résultats TomTom (distances, durées, tracés) : les CGU n'en
 * permettent la conservation que le temps du cache (TTL borné par max-age).
 */
class PurgeRouteEstimates extends Command
{
    protected $signature = 'tricolis:purge-route-estimates';

    protected $description = 'Supprime les estimés d’horaire et propositions d’optimisation expirés.';

    public function handle(): int
    {
        $estimates = TourRouteEstimate::where('expires_at', '<=', now())->delete();
        $proposals = TourOptimizationProposal::where('expires_at', '<=', now())->delete();

        $this->info(sprintf('%d estimé(s) et %d proposition(s) expirés supprimés.', $estimates, $proposals));

        return self::SUCCESS;
    }
}
