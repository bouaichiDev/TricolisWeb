<?php

declare(strict_types=1);

namespace App\Modules\Pallets\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Exceptions\PalletLocationConflict;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Pallets\Services\DepotMovements;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Place (ou déplace) une palette à un emplacement de son dépôt ; ses colis suivent. L'emplacement vu par
 * l'agent arbitre la concurrence : changé entre-temps, conflit, jamais d'écrasement. Même emplacement : rien.
 */
final readonly class StorePallet
{
    public function __construct(private WriteAuditLog $audit, private DepotMovements $movements) {}

    public function execute(Pallet $pallet, StockLocation $location, ?string $expectedLocationId, AuditContext $context, ?string $entryMode = null): Pallet
    {
        return DB::transaction(function () use ($pallet, $location, $expectedLocationId, $context, $entryMode): Pallet {
            $locked = Pallet::whereKey($pallet->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== Pallet::ACTIVE) {
                throw ValidationException::withMessages(['palletId' => ['Cette palette est démontée.']]);
            }
            $from = $locked->stock_location_id;
            if ($from === $location->id) {
                return $locked;
            }
            if ($from !== $expectedLocationId) {
                throw new PalletLocationConflict($locked);
            }

            $locked->forceFill(['stock_location_id' => $location->id, 'version' => $locked->version + 1])->save();
            Package::whereIn('id', DB::table('pallet_packages')->where('pallet_id', $locked->id)->select('package_id'))
                ->update(['current_stock_location_id' => $location->id]);
            $this->movements->record($locked->depot_id, DepotMovement::PALLET_STORED, [
                'pallet_id' => $locked->id, 'from_location_id' => $from, 'to_location_id' => $location->id, 'entry_mode' => $entryMode,
            ], $context);
            $this->audit->execute($context->organizationId, $context->user, 'pallet.stored', $locked, ['locationId' => $from],
                ['locationId' => $location->id, 'locationCode' => $location->location_code], null, $context->ipAddress);

            return $locked;
        });
    }
}
