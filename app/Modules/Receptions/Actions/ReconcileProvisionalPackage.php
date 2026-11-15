<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Packages\Actions\ManagePackageBarcodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Services\DepotMovements;
use App\Modules\Receptions\DTOs\ExceptionalPackageData;
use App\Modules\Receptions\Models\ProvisionalPackage;
use App\Modules\Receptions\Models\Reception;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Rapproche un colis sans fiche (objectif 3), jamais en doublon :
 * - d'un colis déjà déclaré : l'identification Tricolis provisoire et le code externe deviennent ses codes alternatifs
 *   (l'étiquette collée reste valable), le colis prend l'emplacement où l'enregistrement était posé ;
 * - par création : le colis naît dans une commande existante du client de la réception, par l'Action de création
 *   exceptionnelle (droit, motif, audit), avec l'identification Tricolis déjà imprimée comme code-barres.
 * Un enregistrement déjà rapproché n'est jamais rapproché une seconde fois. Droit vérifié par l'appelant.
 */
final readonly class ReconcileProvisionalPackage
{
    public function __construct(private ManagePackageBarcodes $barcodes, private CreateExceptionalPackage $create, private DepotMovements $movements, private WriteAuditLog $audit) {}

    public function toExisting(ProvisionalPackage $provisional, Package $package, AuditContext $context): Package
    {
        return DB::transaction(function () use ($provisional, $package, $context): Package {
            $locked = $this->pending($provisional);
            foreach (array_filter([$locked->barcode, $locked->external_code]) as $code) {
                $this->barcodes->add($package, $locked->organization_id, $code, 'Rapprochement du colis sans fiche '.$locked->barcode, $context);
            }

            return $this->finish($locked, $package, $context, 'existing');
        });
    }

    public function byCreation(ProvisionalPackage $provisional, Reception $reception, string $orderId, AuditContext $context): Package
    {
        return DB::transaction(function () use ($provisional, $reception, $orderId, $context): Package {
            $locked = $this->pending($provisional);
            $package = $this->create->execute($reception, new ExceptionalPackageData($orderId, $locked->barcode, (string) $locked->reason,
                $locked->description, $locked->external_code, $locked->weight), $context);
            if ($locked->external_code !== null) {
                $this->barcodes->add($package, $locked->organization_id, $locked->external_code, 'Code externe du colis sans fiche '.$locked->barcode, $context);
            }

            return $this->finish($locked, $package, $context, 'created');
        });
    }

    private function pending(ProvisionalPackage $provisional): ProvisionalPackage
    {
        $locked = ProvisionalPackage::whereKey($provisional->id)->lockForUpdate()->firstOrFail();

        return $locked->status === ProvisionalPackage::PENDING ? $locked
            : throw ValidationException::withMessages(['provisionalId' => ['Ce colis sans fiche est déjà rapproché.']]);
    }

    private function finish(ProvisionalPackage $provisional, Package $package, AuditContext $context, string $mode): Package
    {
        if ($provisional->stock_location_id !== null && $package->current_stock_location_id !== $provisional->stock_location_id) {
            $from = $package->current_stock_location_id;
            $package->forceFill(['current_stock_location_id' => $provisional->stock_location_id])->save();
            $this->movements->record($provisional->depot_id, DepotMovement::PACKAGE_STORED, ['package_id' => $package->id, 'from_location_id' => $from, 'to_location_id' => $provisional->stock_location_id], $context);
        }
        $provisional->forceFill(['status' => ProvisionalPackage::RECONCILED, 'package_id' => $package->id, 'reconciled_by' => $context->user?->id,
            'reconciled_at' => now(), 'version' => $provisional->version + 1])->save();
        $this->audit->execute($context->organizationId, $context->user, 'provisional_package.reconciled', $provisional, null,
            ['packageId' => $package->id, 'barcode' => $package->barcode, 'mode' => $mode], null, $context->ipAddress);

        return $package;
    }
}
