<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Collections;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Collections\ListCollectionRequest;
use App\Http\Requests\Api\V1\Collections\RejectDeclarationRequest;
use App\Http\Resources\Api\V1\Collections\CollectionDeclarationResource;
use App\Modules\Collections\Actions\ReviewDeclaration;
use App\Modules\Collections\Exceptions\CollectionConflict;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Queries\CollectionListQuery;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Déclarations d'encaissement du chauffeur. Lire : `collections.view`. Valider ou refuser (motif) : `collections.validate`.
 * Ni création ni modification : une déclaration naît sur l'appareil. Déjà tranchée, ou transition absente du référentiel : 409.
 */
class CollectionDeclarationController extends Controller
{
    use BuildsAuditContext;

    public function index(ListCollectionRequest $request, CollectionListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [CollectionDeclaration::class, $organizationId]);

        return ApiResponse::paginated($query->declarations($request, $organizationId)->through(static fn (CollectionDeclaration $declaration) => new CollectionDeclarationResource($declaration)));
    }

    public function show(CollectionDeclaration $declaration): JsonResponse
    {
        $this->guard($declaration);
        $this->authorize('view', $declaration);

        return ApiResponse::ok(new CollectionDeclarationResource($declaration));
    }

    public function approve(Request $request, CollectionDeclaration $declaration, ReviewDeclaration $review): JsonResponse
    {
        $organizationId = $this->guard($declaration);
        $this->authorize('review', $declaration);

        return $this->decided(fn (): CollectionDeclaration => $review->validate($declaration, $this->auditContext($request, $organizationId)));
    }

    public function reject(RejectDeclarationRequest $request, CollectionDeclaration $declaration, ReviewDeclaration $review): JsonResponse
    {
        $organizationId = $this->guard($declaration);
        $this->authorize('review', $declaration);

        return $this->decided(fn (): CollectionDeclaration => $review->reject($declaration, (string) $request->validated('reason'), $this->auditContext($request, $organizationId)));
    }

    /** Une déclaration d'une autre organisation n'existe pas : 404, jamais 403. */
    private function guard(CollectionDeclaration $declaration): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($declaration->organization_id === $organizationId, 404, 'Déclaration introuvable.');

        return $organizationId;
    }

    /** @param  callable(): CollectionDeclaration  $decide */
    private function decided(callable $decide): JsonResponse
    {
        try {
            return ApiResponse::ok(new CollectionDeclarationResource($decide()));
        } catch (CollectionConflict $conflict) {
            return ApiResponse::error($conflict->getMessage(), 409);
        }
    }
}
