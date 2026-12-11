<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\DepotTransferPackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Actions\PalletContent;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Pallets\Services\DepotMovements;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Expédier un transfert (objectif 5) : les colis chargés partent, ceux qui ne l'ont pas été restent au départ (retirés
 * du transfert, audités : expédition partielle). Chaque colis expédié quitte sa palette et son emplacement (mouvement
 * « transféré ») et n'est plus au stock du départ. Au dépôt d'arrivée naît une réception attendue par client, numérotée
 * de la référence du transfert et reliée à lui : le colis n'y sera présent qu'une fois constaté reçu. Rejouée : rien.
 */
final readonly class ShipDepotTransfer
{
    public function __construct(private PalletContent $pallets, private DepotMovements $movements, private WriteAuditLog $audit) {}

    public function execute(DepotTransfer $transfer, ?string $transport, AuditContext $context): DepotTransfer
    {
        return DB::transaction(function () use ($transfer, $transport, $context): DepotTransfer {
            $locked = DepotTransfer::whereKey($transfer->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === DepotTransfer::SHIPPED) {
                return $locked;
            }
            if ($locked->status !== DepotTransfer::PREPARING) {
                throw ValidationException::withMessages(['transferId' => ['Ce transfert est annulé : il ne s’expédie pas.']]);
            }
            $lines = DepotTransferPackage::with('package.order:id,customer_id')->where('depot_transfer_id', $locked->id)
                ->whereIn('status', [DepotTransferPackage::PLANNED, DepotTransferPackage::LOADED])->lockForUpdate()->get();
            $loaded = $lines->where('status', DepotTransferPackage::LOADED);
            if ($loaded->isEmpty()) {
                throw ValidationException::withMessages(['transferId' => ['Aucun colis chargé : scannez les colis au départ avant d’expédier.']]);
            }
            $left = $lines->where('status', DepotTransferPackage::PLANNED);
            DepotTransferPackage::whereIn('id', $left->modelKeys())->update(['status' => DepotTransferPackage::REMOVED, 'updated_at' => now()]);
            foreach ($loaded as $line) {
                $this->leave($locked, $line, $context);
            }
            $receptions = $this->expect($locked, $loaded);

            $locked->forceFill(['status' => DepotTransfer::SHIPPED, 'shipped_at' => now(), 'shipped_by' => $context->user?->id,
                'transport_reference' => $transport ?? $locked->transport_reference, 'version' => $locked->version + 1])->save();
            $this->audit->execute($context->organizationId, $context->user, 'depot_transfer.shipped', $locked, ['status' => DepotTransfer::PREPARING], [
                'status' => DepotTransfer::SHIPPED, 'shipped' => $loaded->count(), 'leftBehind' => $left->pluck('package_id')->values()->all(),
                'receptionIds' => $receptions->modelKeys(), 'transport' => $locked->transport_reference,
            ], null, $context->ipAddress);

            return $locked;
        });
    }

    private function leave(DepotTransfer $transfer, DepotTransferPackage $line, AuditContext $context): void
    {
        $package = Package::whereKey($line->package_id)->lockForUpdate()->firstOrFail();
        $pallet = Pallet::whereIn('id', DB::table('pallet_packages')->where('package_id', $package->id)->select('pallet_id'))->where('status', Pallet::ACTIVE)->first();
        if ($pallet !== null) {
            $this->pallets->remove($pallet, $package, $context);
        }
        $from = $package->current_stock_location_id;
        $package->forceFill(['current_stock_location_id' => null])->save();
        $line->forceFill(['status' => DepotTransferPackage::SHIPPED, 'from_location_id' => $from ?? $line->from_location_id])->save();
        $this->movements->record($transfer->from_depot_id, DepotMovement::PACKAGE_TRANSFERRED_OUT, ['package_id' => $package->id, 'from_location_id' => $from], $context);
    }

    /**
     * Une réception attendue au dépôt d'arrivée par client des colis expédiés.
     *
     * @param  Collection<int, DepotTransferPackage>  $loaded
     * @return \Illuminate\Database\Eloquent\Collection<int, Reception>
     */
    private function expect(DepotTransfer $transfer, Collection $loaded): \Illuminate\Database\Eloquent\Collection
    {
        $receptions = (new Reception)->newCollection();
        foreach ($loaded->groupBy(static fn (DepotTransferPackage $line) => $line->package?->order?->customer_id) as $customerId => $lines) {
            $reception = Reception::create([
                'organization_id' => $transfer->organization_id, 'customer_id' => $customerId, 'depot_id' => $transfer->to_depot_id,
                'external_number' => $transfer->reference, 'status' => 'expected', 'expected_at' => now(),
            ]);
            foreach ($lines as $line) {
                ReceptionPackage::create(['reception_id' => $reception->id, 'package_id' => $line->package_id]);
            }
            DB::table('depot_transfer_receptions')->insert(['depot_transfer_id' => $transfer->id, 'reception_id' => $reception->id]);
            $receptions->push($reception);
        }

        return $receptions;
    }
}
