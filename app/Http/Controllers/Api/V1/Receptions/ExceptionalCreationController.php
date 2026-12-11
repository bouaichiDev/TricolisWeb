<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Receptions;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Receptions\LinkPackageExceptionallyRequest;
use App\Http\Requests\Api\V1\Receptions\StoreExceptionalPackageRequest;
use App\Http\Requests\Api\V1\Receptions\StoreExceptionalReceptionRequest;
use App\Http\Resources\Api\V1\Receptions\ExceptionalCreationResource;
use App\Http\Resources\Api\V1\Receptions\ReceptionPackageResource;
use App\Http\Resources\Api\V1\Receptions\ReceptionResource;
use App\Modules\Receptions\Actions\CreateExceptionalPackage;
use App\Modules\Receptions\Actions\CreateExceptionalReception;
use App\Modules\Receptions\Actions\LinkPackageExceptionally;
use App\Modules\Receptions\DTOs\ExceptionalLinkData;
use App\Modules\Receptions\DTOs\ExceptionalPackageData;
use App\Modules\Receptions\DTOs\ExceptionalReceptionData;
use App\Modules\Receptions\Models\ExceptionalCreation;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Queries\ReceptionListQuery;
use App\Modules\Receptions\Services\ReceptionScope;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Créations exceptionnelles (écart 4), au back-office seulement — jamais depuis le
 * scan : réception pour un transport non annoncé (`receptions.create_exceptional`),
 * colis physique sans fiche (`packages.create_exceptional`), association d'un colis
 * existant (`packages.link_order_exceptional`). Résoudre en même temps un colis
 * inconnu signalé exige aussi `receptions.resolve_exceptions`. Réception hors
 * organisation ou hors dépôts de l'utilisateur : 404.
 */
class ExceptionalCreationController extends Controller
{
    use BuildsAuditContext;

    public function __construct(private readonly ReceptionScope $scope) {}

    public function index(Request $request, string $reception): JsonResponse
    {
        $model = $this->find($request, $reception);

        return ApiResponse::ok(ExceptionalCreationResource::collection(
            ExceptionalCreation::with('creator:id,first_name,last_name')->where('reception_id', $model->id)
                ->orderBy('created_at')->orderBy('id')->get(),
        ));
    }

    public function storeReception(StoreExceptionalReceptionRequest $request, CreateExceptionalReception $create): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('createExceptional', [Reception::class, $organizationId]);

        $reception = $create->execute(ExceptionalReceptionData::fromArray($request->validated()), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new ReceptionResource(
            ReceptionListQuery::withCounts(Reception::query())->with(['customer:id,code,name', 'depot:id,name'])->findOrFail($reception->id),
        ));
    }

    public function storePackage(StoreExceptionalPackageRequest $request, string $reception, CreateExceptionalPackage $create): JsonResponse
    {
        $model = $this->find($request, $reception);
        $this->authorize('createPackageExceptionally', $model);
        $this->authorizeResolution($request, $model);

        $package = $create->execute($model, ExceptionalPackageData::fromArray($request->validated()), $this->auditContext($request, $model->organization_id));

        return $this->link($model->id, $package->id);
    }

    public function storeLink(LinkPackageExceptionallyRequest $request, string $reception, LinkPackageExceptionally $associate): JsonResponse
    {
        $model = $this->find($request, $reception);
        $this->authorize('linkPackageExceptionally', $model);
        $this->authorizeResolution($request, $model);

        $link = $associate->execute($model, ExceptionalLinkData::fromArray($request->validated()), $this->auditContext($request, $model->organization_id));

        return $this->link($model->id, $link->package_id);
    }

    /** Traiter un colis inconnu signalé reste le droit de qui traite les signalements. */
    private function authorizeResolution(Request $request, Reception $reception): void
    {
        if ($request->filled('receptionExceptionId')) {
            $this->authorize('resolveExceptions', $reception);
        }
    }

    private function link(string $receptionId, string $packageId): JsonResponse
    {
        $link = ReceptionPackage::with(['package.order', 'checker'])->where('reception_id', $receptionId)->where('package_id', $packageId)->firstOrFail();

        return ApiResponse::created(new ReceptionPackageResource($link));
    }

    private function find(Request $request, string $id): Reception
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Reception::class, $organizationId]);

        return $this->scope->reception($id, $request->user(), $organizationId);
    }
}
