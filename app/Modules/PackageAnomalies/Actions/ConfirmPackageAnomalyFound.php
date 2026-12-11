<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Actions;

use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Services\AnomalyLocations;
use App\Modules\PackageAnomalies\Services\AnomalyTransitions;
use App\Modules\Packages\Actions\StorePackageAtLocation;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Actions\ConfirmReturnedPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Un responsable confirme qu'un colis est retrouvé, avec motif et emplacement éventuel.
 *
 * Une ligne encore attendue au retour passe par `ConfirmReturnedPackage`, comme le dépôt :
 * chaîne de garde, ligne de retour, audit et vue du stock restent à un seul endroit, et
 * l'emplacement passe par `StorePackageAtLocation`. Un colis déjà ailleurs (livré entre-temps,
 * déjà retourné, sans ligne) n'a rien à confirmer : on range seulement, s'il le faut.
 *
 * L'anomalie se résout d'abord : la confirmation, qui résout l'anomalie du colis si elle
 * passe par le dépôt, n'y trouve plus rien, et le motif du responsable fait foi. L'état constaté
 * reste à l'audit quel que soit le chemin ; seule la confirmation du dépôt en tire une anomalie
 * « endommagé ». **Ce geste ne crée aucun mouvement de stock** : ce qu'une régularisation approuvée
 * a déjà retiré reste retiré, l'écran et l'audit le disent, et le rectifier reste un geste explicite.
 */
final readonly class ConfirmPackageAnomalyFound
{
    public function __construct(
        private AnomalyTransitions $transitions,
        private ResolveAnomalyAsFound $resolve,
        private ConfirmReturnedPackage $confirm,
        private StorePackageAtLocation $store,
    ) {}

    public function execute(PackageAnomaly $anomaly, string $reason, ?string $locationId, ?string $condition, ?int $version, AuditContext $context): PackageAnomaly
    {
        // L'anomalie se verrouille avant la ligne, le dépôt fait l'inverse : un interblocage se rejoue (trois essais).
        return DB::transaction(function () use ($anomaly, $reason, $locationId, $condition, $version, $context): PackageAnomaly {
            $locked = $this->transitions->lock($anomaly, $version);
            $location = $locationId === null ? null : AnomalyLocations::find($locked, $locationId);
            $reason = trim($reason);

            $found = $this->resolve->execute($locked, $reason, ResolveAnomalyAsFound::VIA_BACK_OFFICE, $location?->id, $condition, $context);
            $codes = ReturnCodes::all();
            $line = $found->servicePackage;

            if ($line !== null && $found->tour !== null && in_array($line->status, [...$codes['returnable'], $codes['unloaded']], true)) {
                $this->confirm->execute($line, $found->tour, $condition ?? (string) config('package_anomalies.found_condition'), $reason, $location, null, $codes, $context);
            } elseif ($location !== null) {
                $this->storeAt($found->package_id, $location, $context);
            }

            return $found;
        }, 3);
    }

    private function storeAt(string $packageId, StockLocation $location, AuditContext $context): void
    {
        $package = Package::whereKey($packageId)->lockForUpdate()->firstOrFail();
        $this->store->execute($package, $location, $package->current_stock_location_id, $context);
    }
}
