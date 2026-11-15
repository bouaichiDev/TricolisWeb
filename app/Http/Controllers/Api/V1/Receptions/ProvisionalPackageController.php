<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Receptions;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Actions\ReconcileProvisionalPackage;
use App\Modules\Receptions\Models\ProvisionalPackage;
use App\Modules\Receptions\Models\Reception;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Colis sans fiche (objectif 3) au back-office : liste (en attente par défaut) et rapprochement. Lecture
 * `receptions.view` ; rapprochement `packages.reconcile_provisional`, et `packages.create_exceptional` en plus pour une
 * création. Un enregistrement d'une autre organisation : 404.
 */
class ProvisionalPackageController extends Controller
{
    use BuildsAuditContext;

    public function index(Request $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [ProvisionalPackage::class, $organizationId]);
        $rows = ProvisionalPackage::with(['depot:id,name', 'reception:id,external_number', 'customer:id,code,name', 'location:id,location_code', 'package:id,barcode'])
            ->where('organization_id', $organizationId)->where('status', $request->query('status', ProvisionalPackage::PENDING))->latest()->limit(200)->get();

        return ApiResponse::ok($rows->map(self::row(...))->values());
    }

    public function reconcile(Request $request, string $provisional, ReconcileProvisionalPackage $reconcile): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('reconcile', [ProvisionalPackage::class, $organizationId]);
        $model = ProvisionalPackage::where('organization_id', $organizationId)->whereKey($provisional)->firstOr(static fn () => abort(404, 'Colis sans fiche introuvable.'));
        $data = $request->validate([
            'mode' => ['required', 'string', 'in:existing,create'],
            'packageId' => ['exclude_if:mode,create', 'nullable', 'string', 'ulid'],
            // Ou son code (référence ou code alternatif), résolu comme un scan.
            'packageCode' => ['exclude_if:mode,create', 'nullable', 'required_without:packageId', 'string', 'max:128'],
            'receptionId' => ['required_if:mode,create', 'nullable', 'string', 'ulid'],
            'orderId' => ['required_if:mode,create', 'nullable', 'string', 'ulid'],
        ]);
        $context = $this->auditContext($request, $organizationId);

        if ($data['mode'] === 'existing') {
            $package = Package::when($data['packageId'] ?? null, static fn ($query, $id) => $query->whereKey($id), static fn ($query) => $query->withCode((string) $data['packageCode']))->whereHas('order', static fn ($order) => $order->where('organization_id', $organizationId))->firstOr(static fn () => abort(404, 'Colis introuvable.'));
            $reconcile->toExisting($model, $package, $context);
        } else {
            $this->authorize('createExceptional', [ProvisionalPackage::class, $organizationId]);
            $reception = Reception::where('organization_id', $organizationId)->whereKey($data['receptionId'])->firstOr(static fn () => abort(404, 'Réception introuvable.'));
            $reconcile->byCreation($model, $reception, $data['orderId'], $context);
        }

        return ApiResponse::ok(self::row($model->fresh(['depot:id,name', 'reception:id,external_number', 'customer:id,code,name', 'location:id,location_code', 'package:id,barcode'])));
    }

    /** @return array<string, mixed> */
    private static function row(ProvisionalPackage $row): array
    {
        return [
            'id' => $row->id, 'barcode' => $row->barcode, 'externalCode' => $row->external_code, 'status' => $row->status,
            'depot' => $row->depot === null ? null : ['id' => $row->depot->id, 'name' => $row->depot->name],
            'reception' => $row->reception === null ? null : ['id' => $row->reception->id, 'externalNumber' => $row->reception->external_number],
            'customer' => $row->customer === null ? null : ['id' => $row->customer->id, 'name' => $row->customer->name],
            'description' => $row->description, 'weight' => $row->weight, 'condition' => $row->condition, 'reason' => $row->reason,
            'location' => $row->location?->location_code, 'package' => $row->package === null ? null : ['id' => $row->package->id, 'barcode' => $row->package->barcode],
            'createdAt' => $row->created_at?->toIso8601String(), 'reconciledAt' => $row->reconciled_at?->toIso8601String(),
        ];
    }
}
