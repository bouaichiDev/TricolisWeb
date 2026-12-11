<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Actions\OpenPackageAnomaly;
use App\Modules\PackageAnomalies\Actions\ResolveAnomalyAsFound;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturnLine;
use App\Shared\Support\AuditContext;

/**
 * Ce que le retour d'une tournée fait aux anomalies, dans la transaction du dépôt, sans
 * jamais refuser son geste : le colis est là ou il n'y est pas, c'est un fait.
 *
 * - **Non retrouvé à la clôture** : anomalie « introuvable » ouverte (idempotent).
 * - **Confirmé au dépôt** : une anomalie « introuvable » encore ouverte, que personne n'a
 *   instruite, se résout. Si le colis a été régularisé et reste retenu malgré cela, il
 *   réapparaît : anomalie « réapparu », un responsable décide, il reste hors du stock jusque-là.
 *   En enquête ou en attente d'approbation, clore revient à qui a `packages.manage_anomalies` :
 *   le dépôt garde son fait, une note le dit, l'anomalie se lit « retrouvé, à décider »
 *   (`AnomalyDepotFinding`), et une correction en attente reste en attente.
 * - **Confirmé abîmé** : anomalie « endommagé ». Le dépôt n'est pas bloqué, il peut le
 *   re-préparer ; mais le responsable le voit : avant, personne n'en savait rien.
 */
final readonly class ReturnAnomalies
{
    public function __construct(private OpenPackageAnomaly $open, private ResolveAnomalyAsFound $resolve, private AnomalyTransitions $transitions, private AnomalyFieldNotes $notes) {}

    public function missing(Tour $tour, OrderServicePackage $line, TourReturnLine $row, ?string $reason, AuditContext $context): void
    {
        $this->open->execute($line->package_id, AnomalyCodes::missing(), PackageAnomaly::SOURCE_TOUR_RETURN, $reason, $context, self::links($tour, $line, $row));
    }

    public function confirmed(Tour $tour, OrderServicePackage $line, TourReturnLine $row, string $condition, ?string $reason, AuditContext $context): void
    {
        $unresolved = PackageAnomaly::where('package_id', $line->package_id)->where('anomaly_type', AnomalyCodes::missing())->whereIn('status', AnomalyCodes::unresolved())->first();

        if ($unresolved !== null && $unresolved->status !== AnomalyCodes::open()) {
            $this->notes->foundAtDepot($unresolved, $tour, $condition, $context);
        } else {
            if ($unresolved !== null) {
                $this->resolve->execute($this->transitions->lock($unresolved), $reason ?? 'Confirmé au dépôt.', ResolveAnomalyAsFound::VIA_DEPOT_CONFIRM, $row->stock_location_id, $condition, $context);
            }
            if (AnomalyStockHold::isHeld($line->package_id)) {
                $this->open->execute($line->package_id, AnomalyCodes::reappeared(), PackageAnomaly::SOURCE_TOUR_RETURN, $reason ?? 'Colis régularisé, confirmé au dépôt.', $context, self::links($tour, $line, $row));
            }
        }

        if (in_array($condition, (array) config('package_anomalies.damaged_conditions'), true)) {
            $this->open->execute($line->package_id, AnomalyCodes::damaged(), PackageAnomaly::SOURCE_TOUR_RETURN, $reason, $context, self::links($tour, $line, $row));
        }
    }

    /**
     * @return array<string, string|null>
     */
    private static function links(Tour $tour, OrderServicePackage $line, TourReturnLine $row): array
    {
        return ['order_service_package_id' => $line->id, 'tour_id' => $tour->id, 'tour_return_line_id' => $row->id, 'depot_id' => $tour->depot_id];
    }
}
