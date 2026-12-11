<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Depots;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Depots\StoreDepotUserRequest;
use App\Http\Resources\Api\V1\Depots\DepotUserResource;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Receptions\Actions\AssignDepotUser;
use App\Modules\Receptions\Actions\RemoveDepotUser;
use App\Modules\Receptions\Models\DepotUser;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Agents rattachés à un dépôt. Permission requise : `depot_users.manage`.
 */
class DepotUserController extends Controller
{
    use BuildsAuditContext;

    public function index(Depot $depot): JsonResponse
    {
        $this->guard($depot);

        return ApiResponse::ok(DepotUserResource::collection(
            DepotUser::with('membership.user')->where('depot_id', $depot->id)->orderBy('created_at')->get(),
        ));
    }

    public function store(StoreDepotUserRequest $request, Depot $depot, AssignDepotUser $assign): JsonResponse
    {
        $organizationId = $this->guard($depot);
        $link = $assign->execute($depot, (string) $request->validated('organizationUserId'), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new DepotUserResource($link->load('membership.user')));
    }

    public function destroy(Request $request, Depot $depot, string $depotUser, RemoveDepotUser $remove): JsonResponse
    {
        $organizationId = $this->guard($depot);
        $link = DepotUser::where('depot_id', $depot->id)->whereKey($depotUser)->firstOr(static fn () => abort(404, 'Rattachement introuvable.'));
        $remove->execute($link, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }

    /** Dépôt de l'organisation active (404 sinon) et droit de gérer ses agents. */
    private function guard(Depot $depot): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($depot->agency?->organization_id === $organizationId, 404, 'Dépôt introuvable.');
        $this->authorize('manageUsers', $depot);

        return $organizationId;
    }
}
