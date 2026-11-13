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
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Déclarations d'encaissement du chauffeur. Lire : `collections.view`. Valider ou refuser (motif) : `collections.validate`.
 * Les justificatifs se téléchargent par la déclaration.
 * Ni création ni modification : une déclaration naît sur l'appareil. Déjà tranchée, ou transition absente du référentiel : 409.
 */
class CollectionDeclarationController extends Controller
{
    use BuildsAuditContext;

    /** @var list<string> */
    private const array RELATIONS = ['driver:id,name', 'declarer:id,first_name,last_name', 'validator:id,first_name,last_name', 'rejecter:id,first_name,last_name', 'documents', 'collection.declarations'];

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

        return ApiResponse::ok(new CollectionDeclarationResource($declaration->load(self::RELATIONS)));
    }

    /** Un justificatif de la déclaration (reçu, chèque) : `collections.view` suffit, jamais un document d'ailleurs. */
    public function document(CollectionDeclaration $declaration, string $document): StreamedResponse
    {
        $this->guard($declaration);
        $this->authorize('view', $declaration);
        $file = $declaration->documents()->whereKey($document)->first() ?? abort(404, 'Justificatif introuvable.');
        abort_unless(Storage::disk('local')->exists($file->storage_path), 404, 'Justificatif introuvable.');

        return Storage::disk('local')->download($file->storage_path, $file->file_name, ['Content-Type' => $file->mime_type]);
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
            return ApiResponse::ok(new CollectionDeclarationResource($decide()->load(self::RELATIONS)));
        } catch (CollectionConflict $conflict) {
            return ApiResponse::error($conflict->getMessage(), 409);
        }
    }
}
