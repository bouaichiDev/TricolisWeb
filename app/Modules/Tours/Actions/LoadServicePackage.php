<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Services\AnomalyFieldNotes;
use App\Modules\PackageAnomalies\Services\AnomalyStockHold;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturnLine;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Le chauffeur charge un colis de sa tournée : transfert de responsabilité du
 * dépôt au camion, sur la ligne préparée (`order_service_packages.status`).
 *
 * Seul un colis prêt se charge ; dans tout autre état (encore à préparer,
 * signalé), conflit avec l'état actuel — jamais d'écrasement : la
 * préparation, faite hors ligne au dépôt, peut arriver après. Un colis déjà
 * chargé **sur cette tournée** ne réécrit rien ; chargé sur une autre (service
 * réaffecté), conflit. Chaque chargement est audité (qui, quand, tournée,
 * véhicule) : le dernier audit dit sur quelle tournée il est. Rechargé sur une
 * tournée dont il était déjà revenu, le colis repart pour un nouveau cycle : sa
 * ligne de retour est remise à zéro (l'ancien cycle reste à l'audit), pour ne
 * pas le dire déjà confirmé alors qu'il est dans le camion. Une anomalie le
 * retient (`AnomalyStockHold`), sauf si l'appareil dit, heure plausible à l'appui
 * (`$physicallyAt`), qu'il était déjà chargé quand elle s'est ouverte : c'est un fait
 * physique, et il explique l'anomalie, qu'une note en informe.
 */
final readonly class LoadServicePackage
{
    public function __construct(private WriteAuditLog $audit, private AnomalyFieldNotes $notes) {}

    /** La tournée sur laquelle la ligne a été chargée en dernier (audit de chargement). */
    public static function loadedOn(OrderServicePackage $line): ?string
    {
        // Par l'index (type, entité) : sans le type, MySQL parcourt tous les chargements audités, à chaque livraison (650 ms par opération sur 330 000 lignes d'audit).
        $on = AuditLog::where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)->where('entity_id', $line->id)->where('action', 'order_service_package.loaded')->latest('created_at')->latest('id')->value('new_values');

        return $on['tourId'] ?? null;
    }

    public function execute(OrderServicePackage $line, Tour $tour, string $ready, string $loaded, AuditContext $context, ?CarbonInterface $physicallyAt = null): OrderServicePackage
    {
        return DB::transaction(function () use ($line, $tour, $ready, $loaded, $context, $physicallyAt): OrderServicePackage {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();

            if ($locked->status === $loaded) {
                if (self::loadedOn($locked) === $tour->id) {
                    return $locked;
                }

                throw new ServicePackageConflict($locked, 'Ce colis est déjà chargé sur une autre tournée : faites-le décharger avant de le reprendre.');
            }

            if ($locked->status !== $ready) {
                throw new ServicePackageConflict($locked, 'Ce colis n’est pas prêt : attendez sa préparation au dépôt, ou laissez-le.');
            }
            // Passé en anomalie depuis sa préparation : il ne part pas avant la décision d'un responsable.
            $explained = AnomalyStockHold::assertCirculates($locked, $physicallyAt);

            $locked->forceFill(['status' => $loaded])->save();
            TourReturnLine::where('order_service_package_id', $locked->id)->whereHas('tourReturn', static fn ($return) => $return->where('tour_id', $tour->id))->update([
                'unloaded_at' => null, 'unloaded_at_device' => null, 'unloaded_by' => null, 'unload_condition' => null, 'unload_reason' => null,
                'confirmed_at' => null, 'confirmed_at_device' => null, 'confirmed_by' => null, 'confirm_condition' => null, 'confirm_reason' => null, 'stock_location_id' => null,
            ]);
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.loaded', $locked,
                ['status' => $ready], ['status' => $loaded, 'tourId' => $tour->id, 'vehicleId' => $tour->vehicle_id], null, $context->ipAddress);
            $this->notes->loadedBeforeOpening($explained, $tour, $physicallyAt, $context);

            return $locked;
        });
    }
}
