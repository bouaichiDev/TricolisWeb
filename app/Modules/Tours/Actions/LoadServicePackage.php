<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\Tour;
use App\Shared\Support\AuditContext;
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
 * véhicule) : le dernier audit dit sur quelle tournée il est.
 */
final readonly class LoadServicePackage
{
    public function __construct(private WriteAuditLog $audit) {}

    /** La tournée sur laquelle la ligne a été chargée en dernier (audit de chargement). */
    public static function loadedOn(OrderServicePackage $line): ?string
    {
        $on = AuditLog::where('action', 'order_service_package.loaded')->where('entity_id', $line->id)->latest('created_at')->latest('id')->value('new_values');

        return $on['tourId'] ?? null;
    }

    public function execute(OrderServicePackage $line, Tour $tour, string $ready, string $loaded, AuditContext $context): OrderServicePackage
    {
        return DB::transaction(function () use ($line, $tour, $ready, $loaded, $context): OrderServicePackage {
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

            $locked->forceFill(['status' => $loaded])->save();
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.loaded', $locked,
                ['status' => $ready], ['status' => $loaded, 'tourId' => $tour->id, 'vehicleId' => $tour->vehicle_id], null, $context->ipAddress);

            return $locked;
        });
    }
}
