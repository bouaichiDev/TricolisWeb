<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\Resources\ResourceSnapshotResource;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCharacteristicVersion;
use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Resources\Services\CharacteristicVersions;
use App\Modules\Resources\Services\ResourceHistory;
use App\Shared\Http\Responses\ApiResponse;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Lecture d’une ressource de l’organisation active à une date passée ou à venir. */
class ResourceHistoryController extends Controller
{
    /**
     * Lire une ressource à une date.
     *
     * Permission requise : la lecture du type de ressource (`drivers.view`,
     * `vehicles.view`, `trailers.view` ou `handling_equipment.view`) ; `costs`
     * reste vide sans `resources.costs.view`. Un type inconnu ou une ressource
     * d’une autre organisation renvoie 404.
     *
     * `at` (obligatoire) se lit dans le fuseau de l’organisation : `YYYY-MM-DD`
     * est la fin de ce jour, `YYYY-MM-DDTHH:MM` cet instant. Format invalide : 422.
     * `versions` liste les dates d’effet des versions (vide hors historique) ;
     * `beforeFirstVersion` vaut vrai quand `at` précède la première : les
     * caractéristiques rendues sont alors celles de cette première version.
     * `versioned` est faux pour un engin de manutention ou une ressource sans
     * historique : les caractéristiques sont alors les colonnes actuelles.
     */
    public function show(Request $request, string $resourceType, string $resourceId, ResourceHistory $history, CharacteristicVersions $versions): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = ResourceType::tryFrom($resourceType) ?? abort(404, 'Type de ressource introuvable.');
        $this->authorize('viewFor', [ResourceCharacteristicVersion::class, $type, $organizationId]);
        $request->validate(['at' => ['required', 'string', 'date_format:Y-m-d,Y-m-d\TH:i']]);

        $withCosts = $request->user()->can('viewFor', [ResourceCost::class, $type, $organizationId]);
        $at = $this->instant((string) $request->query('at'), $organizationId);
        $snapshot = $history->at($type, $resourceId, $organizationId, $at, $withCosts);

        $dates = $snapshot->versioned ? $versions->validFromDates($type, $organizationId, $resourceId) : [];
        $timezone = OrganizationClock::timezone($organizationId);

        return ApiResponse::ok([
            ...(new ResourceSnapshotResource($snapshot))->resolve($request),
            'versions' => array_map(fn (CarbonImmutable $d) => ['validFrom' => $d->setTimezone($timezone)->toIso8601String()], $dates),
            'beforeFirstVersion' => $dates !== [] && $at->lt($dates[0]),
        ]);
    }

    /** Date seule : dernière microseconde du jour ; sinon l’instant local demandé. */
    private function instant(string $at, string $organizationId): CarbonImmutable
    {
        if (! str_contains($at, 'T')) {
            return OrganizationClock::dayEnd($at, $organizationId)->subMicrosecond();
        }

        return CarbonImmutable::parse($at, OrganizationClock::timezone($organizationId));
    }
}
