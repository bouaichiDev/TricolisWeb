<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Receptions;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Receptions\CheckReceptionPackageRequest;
use App\Http\Requests\Api\V1\Receptions\ReceptionPhotoRequest;
use App\Http\Resources\Api\V1\Receptions\ReceptionPackageResource;
use App\Modules\Receptions\Actions\AttachReceptionPhoto;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\DTOs\CheckReceptionPackageData;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Services\ReceptionScope;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Colis d'une réception : liste, constat par scan (`receptions.check`),
 * photos. Un conflit de version répond 409 avec l'état serveur.
 */
class ReceptionPackageController extends Controller
{
    use BuildsAuditContext;

    public function __construct(private readonly ReceptionScope $scope) {}

    public function index(Request $request, string $reception): JsonResponse
    {
        $model = $this->find($request, $reception);
        $presence = $request->query('presence');

        return ApiResponse::ok(ReceptionPackageResource::collection(
            ReceptionPackage::with(['package:id,order_id,barcode,reference,description', 'package.order:id,order_number', 'checker:id,first_name,last_name'])
                ->where('reception_id', $model->id)
                ->when(is_string($presence) && $presence !== '', static fn ($query) => $query->where('presence', $presence))
                ->orderBy('created_at')->orderBy('id')
                ->get(),
        ));
    }

    public function check(CheckReceptionPackageRequest $request, string $reception, CheckReceptionPackage $check): JsonResponse
    {
        // Autoriser avant de verrouiller : qui ne peut que consulter ne prend
        // aucun verrou sur la réception.
        $this->authorize('check', $found = $this->find($request, $reception));
        if ($request->input('condition') === 'refused') {
            $this->authorize('refuse', $found);
        }

        $link = DB::transaction(function () use ($request, $reception, $check): ReceptionPackage {
            $model = $this->find($request, $reception, lock: true);

            return $check->execute($model, CheckReceptionPackageData::fromArray($request->validated()), $this->auditContext($request, $model->organization_id));
        });

        return ApiResponse::ok(new ReceptionPackageResource($link->load(['package.order', 'checker'])));
    }

    public function photo(ReceptionPhotoRequest $request, string $reception, string $receptionPackage, AttachReceptionPhoto $attach): JsonResponse
    {
        $model = $this->find($request, $reception);
        $this->authorize('check', $model);
        $link = ReceptionPackage::where('reception_id', $model->id)->whereKey($receptionPackage)->firstOr(static fn () => abort(404, 'Colis introuvable.'));
        $document = $attach->execute($link, $request->file('photo'), $this->auditContext($request, $model->organization_id));

        return ApiResponse::created(['id' => $document->id, 'fileName' => $document->file_name]);
    }

    private function find(Request $request, string $id, bool $lock = false): Reception
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Reception::class, $organizationId]);

        return $this->scope->reception($id, $request->user(), $organizationId, $lock);
    }
}
