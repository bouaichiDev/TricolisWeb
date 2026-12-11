<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Packages;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Modules\Packages\Actions\ManagePackageBarcodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageBarcode;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Codes-barres alternatifs d'un colis, au back-office : historique (actifs et désactivés), association, désactivation.
 * Lecture : `packages.view` ; gestion : `package_barcodes.manage`. Colis d'une autre organisation : 404.
 */
class PackageBarcodeController extends Controller
{
    use BuildsAuditContext;

    public function index(Request $request, string $package): JsonResponse
    {
        $model = $this->find($package, 'viewAny');

        return ApiResponse::ok(PackageBarcode::where('package_id', $model->id)->orderByDesc('created_at')->get()->map(self::row(...))->values());
    }

    public function store(Request $request, string $package, ManagePackageBarcodes $barcodes): JsonResponse
    {
        $model = $this->find($package, 'manage');
        $data = $request->validate(['code' => ['required', 'string', 'max:128'], 'reason' => ['nullable', 'string', 'max:255']]);
        $organizationId = $this->requireOrganizationId();

        return ApiResponse::created(self::row($barcodes->add($model, $organizationId, $data['code'], $data['reason'] ?? null, $this->auditContext($request, $organizationId))));
    }

    public function deactivate(Request $request, string $package, string $barcode, ManagePackageBarcodes $barcodes): JsonResponse
    {
        $model = $this->find($package, 'manage');
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:255']]);
        $alias = PackageBarcode::where('package_id', $model->id)->whereKey($barcode)->firstOr(static fn () => abort(404, 'Code introuvable.'));

        return ApiResponse::ok(self::row($barcodes->deactivate($alias, $data['reason'], $this->auditContext($request, $this->requireOrganizationId()))));
    }

    /** @return array<string, mixed> */
    private static function row(PackageBarcode $alias): array
    {
        return ['id' => $alias->id, 'code' => $alias->code, 'status' => $alias->status, 'reason' => $alias->reason,
            'createdAt' => $alias->created_at?->toIso8601String(), 'deactivatedAt' => $alias->deactivated_at?->toIso8601String()];
    }

    private function find(string $id, string $ability): Package
    {
        $organizationId = $this->requireOrganizationId();
        $package = Package::whereKey($id)->whereHas('order', static fn ($order) => $order->where('organization_id', $organizationId))->firstOr(static fn () => abort(404, 'Colis introuvable.'));
        $this->authorize($ability, [PackageBarcode::class, $organizationId]);

        return $package;
    }
}
