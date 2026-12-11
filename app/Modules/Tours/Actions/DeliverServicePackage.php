<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Services\AnomalyFieldNotes;
use App\Modules\Statuses\Models\Status;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\LastLoads;
use App\Modules\Tours\Services\TruckCustody;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Livrer un colis à un arrêt atteint : la chaîne de possession continue sur la
 * ligne (`order_service_packages.status`) — chargé → livré, refusé, non livré.
 * L'issue est un code du référentiel parmi ceux offerts au chauffeur ; un code
 * qui exige un motif exige un motif. Seul un colis chargé se livre, et pas celui resté dans le
 * camion du chauffeur précédent (`TruckCustody`) ; une autre
 * issue déjà posée → conflit ; la même issue ne réécrit rien (livré deux fois).
 * Audit `order_service_package.delivered` (issue, motif, tournée, arrêt). Une anomalie encore
 * ouverte qui disait le colis introuvable reçoit une note : le fait du terrain la contredit, un
 * responsable la résout.
 */
final readonly class DeliverServicePackage
{
    public function __construct(private WriteAuditLog $audit, private AnomalyFieldNotes $notes) {}

    /**
     * @param  list<string>  $outcomes
     */
    public function execute(OrderServicePackage $line, TourStop $stop, string $outcome, ?string $reason, string $loaded, array $outcomes, AuditContext $context): OrderServicePackage
    {
        $code = in_array($outcome, $outcomes, true)
            ? Status::where('source', MorphMap::ORDER_SERVICE_PACKAGE)->where('code', $outcome)->where('active', true)->first() : null;
        if ($code === null) {
            throw ValidationException::withMessages(['status' => ['Issue de livraison inconnue.']]);
        }
        if ($code->requires_reason && trim((string) $reason) === '') {
            throw ValidationException::withMessages(['reason' => ["Précisez le motif : il est obligatoire pour « {$code->label} »."]]);
        }

        return DB::transaction(function () use ($line, $stop, $outcome, $reason, $loaded, $context): OrderServicePackage {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();

            if ($locked->status === $outcome) {
                return $locked;
            }
            if ($locked->status !== $loaded) {
                throw new ServicePackageConflict($locked, 'Ce colis n’est pas (ou plus) dans le camion : son état a changé.');
            }
            $last = LastLoads::of([$locked->id], true)[$locked->id] ?? null;
            if ($last === null || ($last->new_values['tourId'] ?? null) !== $stop->tour_id) {
                throw new ServicePackageConflict($locked, 'Ce colis a été chargé sur une autre tournée : il n’est pas dans ce camion.');
            }
            if (TruckCustody::stranded($last, $stop->tour)) {
                throw new ServicePackageConflict($locked, TruckCustody::STRANDED);
            }

            $locked->forceFill(['status' => $outcome])->save();
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.delivered', $locked, ['status' => $loaded],
                ['status' => $outcome, 'reason' => $reason, 'tourId' => $stop->tour_id, 'stopId' => $stop->id], null, $context->ipAddress);
            $this->notes->deliveredWhileMissing($locked, $outcome, $context);

            return $locked;
        });
    }
}
