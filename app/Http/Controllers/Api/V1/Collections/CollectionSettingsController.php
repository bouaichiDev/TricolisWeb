<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Collections;

use App\Http\Controllers\Controller;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionMethods;
use App\Modules\Collections\Services\PossibleDuplicates;
use App\Modules\Statuses\Models\Status;
use App\Shared\Database\MorphMap;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * Ce que l'écran des encaissements affiche sans l'écrire en dur : moyens de l'organisation, libellés des statuts
 * (référentiels), fenêtre du « doublon possible ». `collections.view`.
 */
class CollectionSettingsController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [OrderServiceCollection::class, $organizationId]);
        $labels = static fn (string $source): array => Status::where('source', $source)->where('active', true)->orderBy('position')->get(['code', 'label'])
            ->map(static fn (Status $status): array => ['code' => $status->code, 'label' => $status->label])->values()->all();

        return ApiResponse::ok([
            'methods' => collect(CollectionMethods::for($organizationId))->map(static fn (string $label, string $code): array => ['code' => $code, 'label' => $label])->values()->all(),
            'statuses' => $labels(MorphMap::ORDER_SERVICE_COLLECTION),
            'declarationStatuses' => $labels(MorphMap::COLLECTION_DECLARATION),
            'duplicateWindowMinutes' => PossibleDuplicates::windowMinutes(),
        ]);
    }
}
