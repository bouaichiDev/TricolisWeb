<?php

declare(strict_types=1);

namespace App\Modules\Pallets\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Pallets\Services\DepotMovements;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Le contenu d'une palette : y mettre un colis (le retire de son autre palette, un seul geste, deux traces),
 * l'en retirer, démonter la palette. Le colis mis sur palette prend l'emplacement de la palette ; retiré, il
 * garde l'emplacement où il se trouve. L'appelant vérifie que le colis est au dépôt de la palette.
 */
final readonly class PalletContent
{
    public function __construct(private WriteAuditLog $audit, private DepotMovements $movements) {}

    public function add(Pallet $pallet, Package $package, AuditContext $context, ?string $entryMode = null): Pallet
    {
        return DB::transaction(function () use ($pallet, $package, $context, $entryMode): Pallet {
            $locked = $this->active($pallet);
            $current = DB::table('pallet_packages')->where('package_id', $package->id)->lockForUpdate()->first();
            if ($current?->pallet_id === $locked->id) {
                return $locked;
            }

            if ($current !== null) {
                DB::table('pallet_packages')->where('package_id', $package->id)->delete();
            }
            DB::table('pallet_packages')->insert(['id' => (string) Str::ulid(), 'pallet_id' => $locked->id, 'package_id' => $package->id, 'added_by' => $context->user?->id, 'created_at' => now(), 'updated_at' => now()]);
            $from = $package->current_stock_location_id;
            Package::whereKey($package->id)->update(['current_stock_location_id' => $locked->stock_location_id]);
            $this->movements->record($locked->depot_id, DepotMovement::PACKAGE_PALLETIZED, [
                'package_id' => $package->id, 'pallet_id' => $locked->id, 'from_pallet_id' => $current?->pallet_id,
                'from_location_id' => $from, 'to_location_id' => $locked->stock_location_id, 'entry_mode' => $entryMode,
            ], $context);

            return $this->touch($locked, $context, 'pallet.package_added', ['packageId' => $package->id, 'fromPalletId' => $current?->pallet_id]);
        });
    }

    public function remove(Pallet $pallet, Package $package, AuditContext $context): Pallet
    {
        return DB::transaction(function () use ($pallet, $package, $context): Pallet {
            $locked = $this->active($pallet);
            if (DB::table('pallet_packages')->where('pallet_id', $locked->id)->where('package_id', $package->id)->delete() === 0) {
                return $locked;
            }
            $this->movements->record($locked->depot_id, DepotMovement::PACKAGE_UNPALLETIZED, ['package_id' => $package->id, 'from_pallet_id' => $locked->id, 'from_location_id' => $package->current_stock_location_id], $context);

            return $this->touch($locked, $context, 'pallet.package_removed', ['packageId' => $package->id]);
        });
    }

    /** Vide et retire la palette ; ses colis restent là où ils sont. Rejouée, ne fait rien. */
    public function dismantle(Pallet $pallet, AuditContext $context): Pallet
    {
        return DB::transaction(function () use ($pallet, $context): Pallet {
            $locked = Pallet::whereKey($pallet->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === Pallet::DISMANTLED) {
                return $locked;
            }
            $count = DB::table('pallet_packages')->where('pallet_id', $locked->id)->delete();
            $locked->forceFill(['status' => Pallet::DISMANTLED])->save();
            $this->movements->record($locked->depot_id, DepotMovement::PALLET_DISMANTLED, ['pallet_id' => $locked->id, 'from_location_id' => $locked->stock_location_id], $context);

            return $this->touch($locked, $context, 'pallet.dismantled', ['packages' => $count]);
        });
    }

    private function active(Pallet $pallet): Pallet
    {
        $locked = Pallet::whereKey($pallet->id)->lockForUpdate()->firstOrFail();

        return $locked->status === Pallet::ACTIVE ? $locked
            : throw ValidationException::withMessages(['palletId' => ['Cette palette est démontée : créez-en une autre.']]);
    }

    /** @param array<string, mixed> $after */
    private function touch(Pallet $pallet, AuditContext $context, string $action, array $after): Pallet
    {
        $pallet->forceFill(['version' => $pallet->version + 1])->save();
        $this->audit->execute($context->organizationId, $context->user, $action, $pallet, null, $after, null, $context->ipAddress);

        return $pallet;
    }
}
