<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Actions;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\DepotTransferPackage;
use App\Modules\Packages\Models\Package;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Préparer un transfert au dépôt de départ (objectif 5) : le créer (vers un autre dépôt actif de l'organisation), y
 * mettre ou retirer des colis présents au départ, les scanner au chargement, ou l'annuler avant l'expédition. Un colis
 * n'est que dans un transfert en préparation ; un colis absent du transfert n'y entre jamais par un scan de chargement.
 * Chaque geste est rejouable sans effet (même état visé) et audité.
 */
final readonly class PrepareDepotTransfer
{
    public function __construct(private WriteAuditLog $audit) {}

    public function create(string $id, string $fromDepotId, string $toDepotId, ?string $transport, ?string $remark, AuditContext $context): DepotTransfer
    {
        $existing = DepotTransfer::where('organization_id', $context->organizationId)->find($id);
        if ($existing !== null) {
            return $existing;
        }
        $to = Depot::whereHas('agency', static fn ($agency) => $agency->where('organization_id', $context->organizationId))->whereKey($toDepotId)->first();
        if ($to === null || $toDepotId === $fromDepotId || ($to->status ?? 'active') !== 'active') {
            throw ValidationException::withMessages(['toDepotId' => ['Dépôt d’arrivée introuvable, inactif, ou identique au départ.']]);
        }
        $transfer = DepotTransfer::create([
            'id' => $id, 'organization_id' => $context->organizationId, 'reference' => DepotTransfer::referenceFor($id), 'from_depot_id' => $fromDepotId,
            'to_depot_id' => $toDepotId, 'status' => DepotTransfer::PREPARING, 'transport_reference' => $transport, 'remark' => $remark, 'created_by' => $context->user?->id,
        ]);
        $this->audit->execute($context->organizationId, $context->user, 'depot_transfer.created', $transfer, null, ['reference' => $transfer->reference, 'fromDepotId' => $fromDepotId, 'toDepotId' => $toDepotId], null, $context->ipAddress);

        return $transfer;
    }

    /** Mettre (`present`) ou retirer un colis présent au départ. */
    public function content(DepotTransfer $transfer, Package $package, bool $present, AuditContext $context): DepotTransfer
    {
        return DB::transaction(function () use ($transfer, $package, $present, $context): DepotTransfer {
            $locked = $this->preparing($transfer);
            $line = DepotTransferPackage::where('depot_transfer_id', $locked->id)->where('package_id', $package->id)->lockForUpdate()->first();
            $active = $line !== null && $line->status !== DepotTransferPackage::REMOVED;
            if ($present === $active) {
                return $locked;
            }
            if ($present) {
                $elsewhere = DepotTransferPackage::where('package_id', $package->id)->whereIn('status', [DepotTransferPackage::PLANNED, DepotTransferPackage::LOADED])
                    ->whereHas('transfer', static fn ($open) => $open->where('status', DepotTransfer::PREPARING)->whereKeyNot($locked->id))->exists();
                if ($elsewhere) {
                    throw ValidationException::withMessages(['packageId' => ['Ce colis est déjà dans un autre transfert en préparation.']]);
                }
                $line === null
                    ? DepotTransferPackage::create(['depot_transfer_id' => $locked->id, 'package_id' => $package->id, 'status' => DepotTransferPackage::PLANNED, 'from_location_id' => $package->current_stock_location_id])
                    : $line->forceFill(['status' => DepotTransferPackage::PLANNED, 'loaded_at' => null, 'loaded_by' => null])->save();
            } else {
                $line?->forceFill(['status' => DepotTransferPackage::REMOVED])->save();
            }

            return $this->touch($locked, $context, $present ? 'depot_transfer.package_added' : 'depot_transfer.package_removed', ['packageId' => $package->id]);
        });
    }

    /** Le scan au départ : un colis du transfert passe « chargé ». Un colis hors transfert est refusé, jamais ajouté. */
    public function load(DepotTransfer $transfer, Package $package, ?string $entryMode, AuditContext $context): DepotTransfer
    {
        return DB::transaction(function () use ($transfer, $package, $entryMode, $context): DepotTransfer {
            $locked = $this->preparing($transfer);
            $line = DepotTransferPackage::where('depot_transfer_id', $locked->id)->where('package_id', $package->id)
                ->where('status', '!=', DepotTransferPackage::REMOVED)->lockForUpdate()->first()
                ?? throw ValidationException::withMessages(['packageId' => ['Ce colis n’est pas prévu dans ce transfert : ajoutez-le d’abord.']]);
            if ($line->status === DepotTransferPackage::LOADED) {
                return $locked;
            }
            $line->forceFill(['status' => DepotTransferPackage::LOADED, 'loaded_at' => now(), 'loaded_by' => $context->user?->id])->save();

            return $this->touch($locked, $context, 'depot_transfer.package_loaded', ['packageId' => $package->id, 'entryMode' => $entryMode]);
        });
    }

    public function cancel(DepotTransfer $transfer, string $reason, AuditContext $context): DepotTransfer
    {
        return DB::transaction(function () use ($transfer, $reason, $context): DepotTransfer {
            $locked = DepotTransfer::whereKey($transfer->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === DepotTransfer::CANCELLED) {
                return $locked;
            }
            $this->preparing($locked);
            $locked->forceFill(['status' => DepotTransfer::CANCELLED, 'cancelled_by' => $context->user?->id, 'cancelled_at' => now()]);

            return $this->touch($locked, $context, 'depot_transfer.cancelled', ['reason' => $reason]);
        });
    }

    private function preparing(DepotTransfer $transfer): DepotTransfer
    {
        $locked = DepotTransfer::whereKey($transfer->id)->lockForUpdate()->firstOrFail();
        if ($locked->status !== DepotTransfer::PREPARING) {
            throw ValidationException::withMessages(['transferId' => ['Ce transfert n’est plus en préparation (expédié ou annulé).']]);
        }

        return $locked;
    }

    /** @param  array<string, mixed>  $values */
    private function touch(DepotTransfer $transfer, AuditContext $context, string $action, array $values): DepotTransfer
    {
        $transfer->forceFill(['version' => $transfer->version + 1])->save();
        $this->audit->execute($context->organizationId, $context->user, $action, $transfer, null, $values, null, $context->ipAddress);

        return $transfer;
    }
}
