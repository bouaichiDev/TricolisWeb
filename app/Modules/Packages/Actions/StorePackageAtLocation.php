<?php

declare(strict_types=1);

namespace App\Modules\Packages\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Packages\Exceptions\PackageLocationConflict;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Services\DepotMovements;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Range un colis à un emplacement. L'appelant fournit un emplacement où l'on
 * peut ranger, dans le dépôt du colis ; l'action arbitre la concurrence.
 *
 * `packages` n'a pas de version : l'emplacement vu par qui range
 * (`$expectedLocationId`, `null` : aucun) en tient lieu. S'il a changé
 * entre-temps, conflit — jamais d'écrasement. Ranger un colis là où il est
 * déjà ne réécrit rien. Chaque rangement est audité (`package.stored`, de →
 * vers, et le mode de saisie s'il est connu) : c'est la chaîne de garde du colis, reprise dans l'historique
 * des placements (`depot_movements`). Un colis posé sur une palette ne se range pas seul : il suit sa palette,
 * on l'en retire d'abord.
 */
final readonly class StorePackageAtLocation
{
    public function __construct(private WriteAuditLog $audit, private DepotMovements $movements) {}

    public function execute(Package $package, StockLocation $location, ?string $expectedLocationId, AuditContext $context, ?string $entryMode = null): Package
    {
        return DB::transaction(function () use ($package, $location, $expectedLocationId, $context, $entryMode): Package {
            $locked = Package::whereKey($package->getKey())->lockForUpdate()->firstOrFail();
            $current = $locked->current_stock_location_id;

            if ($current === $location->id) {
                return $locked;
            }

            if ($current !== $expectedLocationId) {
                throw new PackageLocationConflict($locked);
            }

            if (DB::table('pallet_packages')->where('package_id', $locked->id)->exists()) {
                throw ValidationException::withMessages(['packageId' => ['Ce colis est sur une palette : placez la palette, ou retirez-le d’abord de la palette.']]);
            }

            $locked->forceFill(['current_stock_location_id' => $location->id])->save();
            $this->audit->execute($context->organizationId, $context->user, 'package.stored', $locked,
                ['locationId' => $current], ['locationId' => $location->id, 'locationCode' => $location->location_code] + ($entryMode === null ? [] : ['entryMode' => $entryMode]),
                null, $context->ipAddress);
            $this->movements->record((string) $location->depot_id, DepotMovement::PACKAGE_STORED, [
                'package_id' => $locked->id, 'from_location_id' => $current, 'to_location_id' => $location->id, 'entry_mode' => $entryMode,
            ], $context);

            return $locked;
        });
    }
}
