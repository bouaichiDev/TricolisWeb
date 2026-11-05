<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyNote;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Tours\Models\Tour;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Collection;

/**
 * Le terrain parle à l'enquête : un fait physique arrivé par l'appareil laisse une note sur
 * l'anomalie qu'il explique ou contredit. Une note du terrain n'ouvre pas l'enquête et ne change
 * aucun statut : seul un responsable en décide. Elle vaut aussi sur une anomalie résolue (régularisée) :
 * c'est un fait, le geste « ajouter une note » reste, lui, refusé. La version change : une décision
 * préparée sans ce fait reçoit 409. Audit `package_anomaly.note_added`, `origin` : `field`.
 */
final readonly class AnomalyFieldNotes
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  Collection<int, PackageAnomaly>  $anomalies
     */
    public function loadedBeforeOpening(Collection $anomalies, Tour $tour, ?CarbonInterface $at, AuditContext $context): void
    {
        $time = $at?->copy()->utc()->format('d/m/Y H:i');

        $this->record($anomalies, "Déjà chargé sur la tournée {$tour->tour_number} le {$time} UTC (heure de l’appareil), avant l’ouverture de cette anomalie.", $context);
    }

    public function deliveredWhileMissing(OrderServicePackage $line, string $outcome, AuditContext $context): void
    {
        $open = PackageAnomaly::where('package_id', $line->package_id)->whereIn('status', AnomalyCodes::unresolved())->whereIn('anomaly_type', AnomalyCodes::holdsStockTypes())->get();

        $this->record($open, "Issue de livraison reçue de l’appareil : {$outcome}. Le colis a été livré ou présenté : à résoudre par un responsable.", $context);
    }

    /** Le dépôt a confirmé le colis alors qu'une enquête est en cours : un fait, pas une décision. */
    public function foundAtDepot(PackageAnomaly $anomaly, Tour $tour, string $condition, AuditContext $context): void
    {
        $this->record($anomaly->newCollection([$anomaly]), "Confirmé au dépôt au retour de la tournée {$tour->tour_number}, état « {$condition} » : colis retrouvé, à décider par un responsable.", $context);
    }

    /**
     * @param  Collection<int, PackageAnomaly>  $anomalies
     */
    private function record(Collection $anomalies, string $note, AuditContext $context): void
    {
        foreach ($anomalies as $anomaly) {
            $locked = PackageAnomaly::whereKey($anomaly->id)->lockForUpdate()->firstOrFail();
            $row = PackageAnomalyNote::create(['package_anomaly_id' => $locked->id, 'author_id' => $context->user?->id, 'note' => $note, 'created_at' => now()]);
            $locked->forceFill(['version' => $locked->version + 1])->save();
            $this->audit->execute($context->organizationId, $context->user, 'package_anomaly.note_added', $locked, null,
                ['noteId' => $row->id, 'note' => $note, 'origin' => 'field'], null, $context->ipAddress);
        }
    }
}
