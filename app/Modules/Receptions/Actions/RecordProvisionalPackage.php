<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageBarcode;
use App\Modules\Receptions\Models\ProvisionalPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Enregistre un colis sans fiche (objectif 3) : identification Tricolis dérivée de l'identifiant de l'appareil, motif
 * obligatoire, emplacement facultatif. Un code externe déjà porté par un colis est refusé : il faut alors associer ou
 * constater ce colis, pas en déclarer un second. Rejoué (même identifiant), rend l'enregistrement existant. Audité.
 *
 * @param  array<string, mixed>  $attributes  colonnes de `provisional_packages` (hors identifiants)
 */
final readonly class RecordProvisionalPackage
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param array<string, mixed> $attributes */
    public function execute(string $id, string $depotId, array $attributes, AuditContext $context): ProvisionalPackage
    {
        if (mb_strlen(trim((string) ($attributes['reason'] ?? ''))) < 3) {
            throw ValidationException::withMessages(['reason' => ['Indiquez pourquoi ce colis est créé (3 caractères au moins).']]);
        }

        return DB::transaction(function () use ($id, $depotId, $attributes, $context): ProvisionalPackage {
            $existing = ProvisionalPackage::whereKey($id)->lockForUpdate()->first();
            if ($existing !== null) {
                return $existing->depot_id === $depotId ? $existing : throw ValidationException::withMessages(['id' => ['Identifiant déjà pris.']]);
            }
            $external = isset($attributes['external_code']) ? trim((string) $attributes['external_code']) : null;
            if ($external !== null && $external !== '' && (Package::withCode($external)->exists() || PackageBarcode::where('organization_id', $context->organizationId)->where('code', $external)->exists())) {
                throw ValidationException::withMessages(['externalCode' => ['Ce code désigne déjà un colis : constatez-le ou associez-le plutôt que d’en créer un.']]);
            }

            $provisional = ProvisionalPackage::create([...$attributes, 'id' => $id, 'organization_id' => $context->organizationId, 'depot_id' => $depotId,
                'barcode' => ProvisionalPackage::barcodeFor($id), 'external_code' => $external === '' ? null : $external,
                'status' => ProvisionalPackage::PENDING, 'created_by' => $context->user?->id]);
            $this->audit->execute($context->organizationId, $context->user, 'provisional_package.created', $provisional, null,
                $provisional->only(['barcode', 'external_code', 'reception_id', 'customer_id', 'condition', 'reason', 'stock_location_id']), null, $context->ipAddress);

            return $provisional;
        });
    }
}
