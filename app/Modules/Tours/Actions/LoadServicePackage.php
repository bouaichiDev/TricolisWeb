<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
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
 * chargé ne réécrit rien. Chaque chargement est audité (qui, quand,
 * tournée, véhicule).
 */
final readonly class LoadServicePackage
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(OrderServicePackage $line, Tour $tour, string $ready, string $loaded, AuditContext $context): OrderServicePackage
    {
        return DB::transaction(function () use ($line, $tour, $ready, $loaded, $context): OrderServicePackage {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();

            if ($locked->status === $loaded) {
                return $locked;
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
