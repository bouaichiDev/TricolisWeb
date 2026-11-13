<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Receptions;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Receptions\ListReceptionRequest;
use App\Http\Requests\Api\V1\Receptions\ReceptionDecisionRequest;
use App\Http\Resources\Api\V1\Receptions\ReceptionResource;
use App\Modules\Receptions\Actions\CloseReception;
use App\Modules\Receptions\Actions\ReopenReception;
use App\Modules\Receptions\DTOs\CloseJustification;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Queries\ReceptionListQuery;
use App\Modules\Receptions\Services\ReceptionScope;
use App\Modules\Receptions\Support\DamageCauses;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Réceptions des dépôts de l'utilisateur. Voir : `receptions.view` ;
 * clôturer et rouvrir : `receptions.close` ; clôturer partiellement, avec motif :
 * `receptions.close_partial` en plus. Aucune création : l'import crée.
 */
class ReceptionController extends Controller
{
    use BuildsAuditContext;

    public function __construct(private readonly ReceptionScope $scope) {}

    public function index(ListReceptionRequest $request, ReceptionListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Reception::class, $organizationId]);
        $page = $query->apply($this->scope->receptions($request->user(), $organizationId), $request->validated())
            ->paginate((int) ($request->validated('perPage') ?? 25));

        return ApiResponse::paginated($page->through(static fn (Reception $reception) => (new ReceptionResource($reception))->resolve()));
    }

    /**
     * Les causes codées d'un dommage (`receptions.damage_causes`), les mêmes que celles servies à l'application.
     *
     * Permission requise : `receptions.view`.
     */
    public function damageCauses(): JsonResponse
    {
        $this->authorize('viewAny', [Reception::class, $this->requireOrganizationId()]);

        return ApiResponse::ok(DamageCauses::settings());
    }

    public function show(Request $request, string $reception): JsonResponse
    {
        return ApiResponse::ok(new ReceptionResource($this->fresh($this->find($request, $reception)->id)));
    }

    public function close(ReceptionDecisionRequest $request, string $reception, CloseReception $close): JsonResponse
    {
        $model = $this->find($request, $reception);
        $this->authorize('close', $model);
        $justification = new CloseJustification($request->validated('reason'), null, $request->user()->can('closePartially', $model));
        $close->execute($model, $request->boolean('partial'), $this->auditContext($request, $model->organization_id), $justification);

        return ApiResponse::ok(new ReceptionResource($this->fresh($model->id)));
    }

    public function reopen(ReceptionDecisionRequest $request, string $reception, ReopenReception $reopen): JsonResponse
    {
        $model = $this->find($request, $reception);
        $this->authorize('close', $model);
        $reopen->execute($model, (string) $request->validated('reason'), $this->auditContext($request, $model->organization_id));

        return ApiResponse::ok(new ReceptionResource($this->fresh($model->id)));
    }

    private function find(Request $request, string $id): Reception
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Reception::class, $organizationId]);

        return $this->scope->reception($id, $request->user(), $organizationId);
    }

    private function fresh(string $id): Reception
    {
        return ReceptionListQuery::withCounts(Reception::query())->with(['customer:id,code,name', 'depot:id,name'])->findOrFail($id);
    }
}
