<?php

declare(strict_types=1);

namespace App\Modules\Packages\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageBarcode;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Associer un code externe à un colis, ou le désactiver. Jamais de nouveau colis, jamais de changement de la
 * référence principale. Un code déjà porté (référence d'un colis, ou alternatif d'un autre colis, même désactivé)
 * est refusé : un même code ne désigne jamais deux colis. Rejoué à l'identique, ne réécrit rien. Audité.
 */
final readonly class ManagePackageBarcodes
{
    public function __construct(private WriteAuditLog $audit) {}

    public function add(Package $package, string $organizationId, string $code, ?string $reason, AuditContext $context): PackageBarcode
    {
        $code = trim($code);
        if ($code === '' || mb_strlen($code) > 128) {
            throw ValidationException::withMessages(['code' => ['Code-barres vide ou trop long.']]);
        }

        return DB::transaction(function () use ($package, $organizationId, $code, $reason, $context): PackageBarcode {
            if (Package::where('barcode', $code)->exists()) {
                throw ValidationException::withMessages(['code' => ['Ce code est déjà la référence d’un colis.']]);
            }
            $existing = PackageBarcode::where('organization_id', $organizationId)->where('code', $code)->lockForUpdate()->first();
            if ($existing !== null && $existing->package_id !== $package->id) {
                throw ValidationException::withMessages(['code' => ['Ce code est déjà associé à un autre colis.']]);
            }
            if ($existing?->status === PackageBarcode::ACTIVE) {
                return $existing;
            }

            $alias = $existing ?? new PackageBarcode(['organization_id' => $organizationId, 'package_id' => $package->id, 'code' => $code]);
            $alias->forceFill(['status' => PackageBarcode::ACTIVE, 'reason' => $reason, 'created_by' => $context->user?->id, 'deactivated_by' => null, 'deactivated_at' => null])->save();
            $this->audit->execute($context->organizationId, $context->user, 'package.barcode_added', $package, null, ['code' => $code, 'reason' => $reason], null, $context->ipAddress);
            // Le colis change de codes : le flux différentiel des appareils doit le renvoyer (dépôt, chauffeur).
            $package->touch();

            return $alias;
        });
    }

    public function deactivate(PackageBarcode $alias, string $reason, AuditContext $context): PackageBarcode
    {
        return DB::transaction(function () use ($alias, $reason, $context): PackageBarcode {
            $locked = PackageBarcode::whereKey($alias->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === PackageBarcode::INACTIVE) {
                return $locked;
            }
            $locked->forceFill(['status' => PackageBarcode::INACTIVE, 'deactivated_by' => $context->user?->id, 'deactivated_at' => now(), 'reason' => $reason])->save();
            $this->audit->execute($context->organizationId, $context->user, 'package.barcode_deactivated', $locked->package, ['code' => $locked->code], ['reason' => $reason], null, $context->ipAddress);
            $locked->package?->touch();

            return $locked;
        });
    }
}
