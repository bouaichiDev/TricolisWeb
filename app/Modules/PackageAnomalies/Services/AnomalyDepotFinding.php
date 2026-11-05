<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Tours\Models\TourReturnLine;

/**
 * « Retrouvé, à décider » : le dépôt a confirmé le colis depuis l'ouverture d'une anomalie en enquête ou en attente d'approbation,
 * et seul un responsable la clôt (`ReturnAnomalies`). Ce n'est pas un statut du référentiel : l'attente d'approbation doit
 * rester lisible et suivre sa demande, et un statut de plus pour le même état ajouterait des transitions sans rien décider.
 * C'est un fait lu sur la ligne du retour, à côté du statut. Remonté dans le camion, le colis repart d'une ligne vide : le fait tombe.
 */
final class AnomalyDepotFinding
{
    public static function awaitsDecision(PackageAnomaly $anomaly): bool
    {
        return in_array($anomaly->status, [AnomalyCodes::investigating(), AnomalyCodes::awaitingApproval()], true)
            && TourReturnLine::where('package_id', $anomaly->package_id)->whereNotNull('confirmed_at')->where('confirmed_at', '>=', $anomaly->opened_at)->exists();
    }
}
