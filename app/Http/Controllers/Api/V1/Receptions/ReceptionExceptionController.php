<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Receptions;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Receptions\ResolveReceptionExceptionRequest;
use App\Http\Resources\Api\V1\Receptions\ReceptionExceptionResource;
use App\Modules\Receptions\Actions\ResolveReceptionException;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Receptions\Services\ReceptionScope;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Colis inconnus signalés en réception : liste (`receptions.view`) et
 * traitement (`receptions.resolve_exceptions`), dans les dépôts de
 * l'utilisateur. Hors périmètre : 404. Aucune création de colis ici.
 */
class ReceptionExceptionController extends Controller
{
    use BuildsAuditContext;

    public function __construct(private readonly ReceptionScope $scope) {}

    public function index(Request $request, string $reception): JsonResponse
    {
        $model = $this->find($request, $reception);

        return ApiResponse::ok(ReceptionExceptionResource::collection(
            ReceptionException::with(['reporter:id,first_name,last_name', 'resolver:id,first_name,last_name'])
                ->where('reception_id', $model->id)->orderBy('reported_at')->orderBy('id')->get(),
        ));
    }

    public function resolve(ResolveReceptionExceptionRequest $request, string $reception, string $exception, ResolveReceptionException $resolve): JsonResponse
    {
        $model = $this->find($request, $reception);
        $this->authorize('resolveExceptions', $model);
        $found = ReceptionException::where('reception_id', $model->id)->whereKey($exception)->firstOr(static fn () => abort(404, 'Exception introuvable.'));

        $resolved = $resolve->execute($found, (string) $request->validated('outcome'), $request->validated('note'), $this->auditContext($request, $model->organization_id));

        return ApiResponse::ok(new ReceptionExceptionResource($resolved->load(['reporter', 'resolver'])));
    }

    private function find(Request $request, string $id): Reception
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Reception::class, $organizationId]);

        return $this->scope->reception($id, $request->user(), $organizationId);
    }
}
