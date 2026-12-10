<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Drivers;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Drivers\StoreTeamRequest;
use App\Http\Requests\Api\V1\Drivers\UpdateTeamRequest;
use App\Http\Resources\Api\V1\Drivers\TeamResource;
use App\Modules\Drivers\Actions\CreateTeam;
use App\Modules\Drivers\Actions\DeleteTeam;
use App\Modules\Drivers\Actions\UpdateTeam;
use App\Modules\Drivers\DTOs\TeamData;
use App\Modules\Drivers\Models\Team;
use App\Shared\Http\Requests\ListRequest;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Équipes de l'organisation active.
 */
class TeamController extends Controller
{
    use BuildsAuditContext;

    private const array SORTABLE = ['code', 'name', 'status'];

    /**
     * Lister les équipes.
     *
     * Permission requise : `teams.view`. Recherche sur `code` et `name` ;
     * filtre `status` ; tri sur `code`, `name`, `status`.
     */
    public function index(ListRequest $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Team::class, $organizationId]);

        $query = Team::inOrganization($organizationId)->with('members.driver');

        if ($request->filled('search')) {
            $search = $request->validated('search');
            $query->where(fn ($b) => $b->where('code', 'like', "%{$search}%")->orWhere('name', 'like', "%{$search}%"));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->validated('status'));
        }

        $paginator = $query
            ->orderBy($request->getSort('code', self::SORTABLE), $request->getDirection())
            ->paginate($request->getPerPage());

        return ApiResponse::paginated($paginator->through(fn (Team $t) => new TeamResource($t)));
    }

    /**
     * Créer une équipe.
     *
     * Permission requise : `teams.create`. Au plus un responsable, et c'est un
     * chauffeur ; les membres appartiennent à l'organisation active.
     */
    public function store(StoreTeamRequest $request, CreateTeam $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [Team::class, $organizationId]);

        $team = $action->execute(TeamData::fromValidated($request->validated()), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new TeamResource($team->load('members.driver')));
    }

    /**
     * Consulter une équipe.
     *
     * Permission requise : `teams.view`. Une équipe hors périmètre renvoie 404.
     */
    public function show(Request $request, Team $team): JsonResponse
    {
        $this->guardScope($team);
        $this->authorize('view', $team);

        return ApiResponse::ok(new TeamResource($team->load('members.driver')));
    }

    /**
     * Modifier une équipe.
     *
     * Permission requise : `teams.update`. Si `members` est fourni, il remplace
     * tous les membres ; sinon ils sont conservés.
     */
    public function update(UpdateTeamRequest $request, Team $team, UpdateTeam $action): JsonResponse
    {
        $organizationId = $this->guardScope($team);
        $this->authorize('update', $team);

        $validated = $request->validated();
        $updated = $action->execute(
            $team,
            array_intersect_key($validated, array_flip(['code', 'name', 'status'])),
            $validated['members'] ?? null,
            $this->auditContext($request, $organizationId),
        );

        return ApiResponse::ok(new TeamResource($updated->load('members.driver')));
    }

    /**
     * Supprimer une équipe.
     *
     * Permission requise : `teams.delete`.
     *
     * @response 204
     */
    public function destroy(Request $request, Team $team, DeleteTeam $action): JsonResponse
    {
        $organizationId = $this->guardScope($team);
        $this->authorize('delete', $team);

        $action->execute($team, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }

    private function guardScope(Team $team): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($team->organization_id === $organizationId, 404, 'Équipe introuvable.');

        return $organizationId;
    }
}
