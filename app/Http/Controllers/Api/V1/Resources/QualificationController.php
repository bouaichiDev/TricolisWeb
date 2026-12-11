<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\StoreQualificationRequest;
use App\Http\Requests\Api\V1\Resources\UpdateQualificationRequest;
use App\Http\Resources\Api\V1\Resources\QualificationResource;
use App\Modules\Resources\Actions\CreateQualification;
use App\Modules\Resources\Actions\DeleteQualification;
use App\Modules\Resources\Actions\UpdateQualification;
use App\Modules\Resources\Exceptions\QualificationInUse;
use App\Modules\Resources\Models\Qualification;
use App\Shared\Http\Requests\ListRequest;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Aptitudes (permis, habilitations, équipements) de l'organisation active. */
class QualificationController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les aptitudes.
     *
     * Permission requise : `qualifications.manage` ou `resources.qualifications.grant`.
     * Filtres facultatifs : `kind` (skill, equipment) et `target` (person, transport).
     */
    public function index(ListRequest $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Qualification::class, $organizationId]);

        $query = Qualification::inOrganization($organizationId)->with('valueUnit');

        if ($request->filled('search')) {
            $search = $request->validated('search');
            $query->where(fn ($q) => $q->where('code', 'like', "%{$search}%")->orWhere('name', 'like', "%{$search}%"));
        }
        foreach (['kind', 'target'] as $filter) {
            if (is_string($request->query($filter))) {
                $query->where($filter, $request->query($filter));
            }
        }

        $sort = $request->getSort('name', ['code', 'name', 'kind', 'target']);
        $paginator = $query->orderBy($sort, $request->getDirection())->paginate($request->getPerPage());

        return ApiResponse::paginated($paginator->through(fn (Qualification $q) => new QualificationResource($q)));
    }

    /** Créer une aptitude. Permission requise : `qualifications.manage`. */
    public function store(StoreQualificationRequest $request, CreateQualification $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [Qualification::class, $organizationId]);

        $qualification = $action->execute($request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new QualificationResource($qualification->load('valueUnit')));
    }

    /** Consulter une aptitude. */
    public function show(Qualification $qualification): JsonResponse
    {
        $this->guardScope($qualification);
        $this->authorize('view', $qualification);

        return ApiResponse::ok(new QualificationResource($qualification->load('valueUnit')));
    }

    /** Modifier une aptitude (422 pour une aptitude système). Permission requise : `qualifications.manage`. */
    public function update(UpdateQualificationRequest $request, Qualification $qualification, UpdateQualification $action): JsonResponse
    {
        $organizationId = $this->guardScope($qualification);
        $this->authorize('update', $qualification);

        $updated = $action->execute($qualification, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new QualificationResource($updated->load('valueUnit')));
    }

    /**
     * Supprimer une aptitude.
     *
     * Permission requise : `qualifications.manage`. Refusé en 422 pour une
     * aptitude système, en 409 tant qu'elle est attribuée ou exigée.
     *
     * @response 204
     */
    public function destroy(Request $request, Qualification $qualification, DeleteQualification $action): JsonResponse
    {
        $organizationId = $this->guardScope($qualification);
        $this->authorize('delete', $qualification);

        try {
            $action->execute($qualification, $this->auditContext($request, $organizationId));
        } catch (QualificationInUse $exception) {
            return ApiResponse::error($exception->getMessage(), 409);
        }

        return ApiResponse::noContent();
    }

    private function guardScope(Qualification $qualification): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($qualification->organization_id === $organizationId, 404, 'Aptitude introuvable.');

        return $organizationId;
    }
}
